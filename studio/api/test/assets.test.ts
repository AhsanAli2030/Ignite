import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { appUploads, mediaProblem, pieceMedia, readAttached, shownImages, uploadedFiles } from '../../builder/src/uploads';
import { SITES } from '../../web/src/lib/mock/studio/site/fixtures';
import { AssetsService, assetKeys, type AssetOwner, type AssetRoots } from '../src/studio/assets.service';
import { JobsService } from '../src/studio/jobs/jobs.service';
import { APP_ASSETS, SPECS } from '../src/studio/paths';
import { ASSET_GONE, ASSET_PENDING, MAX_ASSETS, MAX_VISION_IMAGES, REMOVED_IMAGE, attachmentsNote, visionPicks, type ChangeContextAsset } from '../src/studio/shared';
import { snapshotSpec } from '../src/studio/spec-versions';
import chassis from '../../../apps/web/next.config';
import sitekit from '../../sitekit/next.config';

/**
 * A project's images (spec §11.7, item 3) on plain inputs: temp folders for every root, no Nest, no database. One store holds a
 * website's and an app's; the bytes decide what a file is, a key is never issued twice, an image in use stays (409), and an app's
 * images are copied into the generated app and told to the change's runner.
 */
const root = mkdtempSync(path.join(tmpdir(), 'assets-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const dirs = (): AssetRoots => ({ siteSpecs: path.join(root, 'site-specs'), appAssets: path.join(root, 'studio-data', 'assets'), specs: path.join(root, 'specs'), gen: path.join(root, 'gen-projects') });
let roots = dirs();
let store = new AssetsService(roots);
beforeEach(() => {
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  roots = dirs();
  store = new AssetsService(roots);
});

const APP: AssetOwner = { slug: 'harbour', kind: 'APP' };
const SITE: AssetOwner = { slug: 'ateliertejo', kind: 'SITE' };

/** Real headers, as the API reads them: a 1×1 PNG, a JPEG whose frame says 32×16, an AVIF's box, an SVG. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const JPEG = Buffer.from('ffd8ffe000104a46494600010100000100010000ffc0000b080010002001011100ffd9', 'hex');
const AVIF = Buffer.concat([Buffer.from([0, 0, 0, 0x1c]), Buffer.from('ftypavif'), Buffer.alloc(16)]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20" viewBox="0 0 40 20"><rect width="40" height="20"/></svg>');
const up = (name: string, buffer: Buffer) => ({ originalname: name, size: buffer.length, buffer });
const refused = (run: () => unknown) => { try { run(); } catch (e) { return e as Error & { getStatus(): number }; } throw new Error('it was not refused'); };

describe('what an upload is', () => {
  test('the bytes decide: a PNG under any name is a PNG, and its size is read from the header', () => {
    const a = store.add(APP, up('notes.txt', PNG), {});
    expect(a.file).toBe('photo1.png');
    expect([a.width, a.height]).toEqual([1, 1]);
    const j = store.add(APP, up('whatever', JPEG), {});
    expect([j.file, j.width, j.height]).toEqual(['photo2.jpg', 32, 16]);
    expect(store.add(APP, up('x', AVIF), {}).file).toBe('photo3.avif');
  });

  test('a file that only says it is an image is refused, whatever the name or the browser called it', () => {
    const e = refused(() => store.add(APP, up('photo.png', Buffer.from('this is not an image at all, only text')), {}));
    expect(e.getStatus()).toBe(400);
    expect(e.message).toBe('Upload a PNG, JPG, WebP, AVIF or SVG image');
    expect(store.list(APP)).toEqual([]);
  });

  test('an empty file and a body over 8 MB are refused in words', () => {
    expect(refused(() => store.add(APP, undefined, {})).message).toBe('Choose an image to upload');
    expect(refused(() => store.add(APP, { originalname: 'a.png', size: 0, buffer: Buffer.alloc(0) }, {})).message).toBe('Choose an image to upload');
    expect(refused(() => store.add(APP, { originalname: 'a.png', size: 8 * 1024 * 1024 + 1, buffer: PNG }, {})).message).toBe('That image is over 8 MB');
  });

  test('an SVG that could run something is refused: a script, an event handler, an embedded page; a plain one is kept', () => {
    for (const bad of [
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><iframe src="x"></iframe></foreignObject></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect/></a></svg>',
    ]) {
      const e = refused(() => store.add(APP, up('logo.svg', Buffer.from(bad)), {}));
      expect(e.message).toBe('That SVG contains scripts or embedded pages, so it can’t be used');
    }
    expect(store.list(APP)).toEqual([]);
    const ok = store.add(APP, up('mark.svg', SVG), {});
    expect([ok.file, ok.width, ok.height]).toEqual(['photo1.svg', 40, 20]);
  });

  test('an SVG is read against what it may hold: character references, links and animations that would run something are refused', () => {
    const svg = (inner: string, attrs = '') => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"${attrs}>${inner}</svg>`;
    for (const bad of [
      svg('<a href="&#106;avascript:alert(1)"><rect/></a>'),                         // a character reference
      svg('<a href="&#x6A;&#x61;vascript:alert(1)"><rect/></a>'),
      svg('<a xlink:href="java&#9;script:alert(1)"><rect/></a>'),                    // a tab inside the scheme
      svg('<a href="&colon;"><rect/></a>'),                                          // a name the document would have to define
      svg('<use xlink:href="https://evil.example/x.svg#a"/>'),                       // a link out of the document
      svg('<image href="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="/>'),
      svg('<rect/>', ' onload="alert(1)"'),
      svg('<rect/>', ' ONLOAD = "alert(1)"'),
      svg('<rect onclick="alert(1)"/>'),
      svg('<animate attributeName="href" values="javascript:alert(1)"/>'),
      svg('<set attributeName="href" to="javascript:alert(1)"/>'),
      svg('<svg:script xmlns:svg="http://www.w3.org/2000/svg">alert(1)</svg:script>'),
      svg('<style>@import url(https://evil.example/x.css);</style>'),
      svg('<style>rect { fill: url(javascript:alert(1)) }</style>'),
      svg('<rect style="fill:url(https://evil.example/p)"/>'),
      '<svg xmlns="http://www.w3.org/2000/svg"><rect/>',                              // not well-formed: never guessed at
      '<svg xmlns="http://www.w3.org/2000/svg" onload=alert(1)><rect/></svg>',
      svg('<rect/>') + '<svg xmlns="http://www.w3.org/2000/svg"/>',                   // a second document
      svg(`<style>@im<!-- -->port 'https://evil.example/x.css';</style>`),             // a rule split by a comment
    ]) expect(refused(() => store.add(APP, up('logo.svg', Buffer.from(bad)), {})).message, bad).toBe('That SVG contains scripts or embedded pages, so it can’t be used');
    expect(refused(() => store.add(APP, up('logo.svg', Buffer.from(svg('<rect/>').replace('<svg', '<!DOCTYPE svg [<!ENTITY x "y">]><svg'))), {})).getStatus()).toBe(400);   // a DTD of its own: not read as an SVG at all
    expect(refused(() => store.add(APP, up('logo.svg', Buffer.from(`<!DOCTYPE svg SYSTEM "x><svg xmlns='http://www.w3.org/2000/svg'/><!--">\n${svg('<script>alert(document.domain)</script>')}\n<!-- x -->`)), {})).getStatus()).toBe(400);   // a ">" in a DOCTYPE's literal hides a real document behind a fake root
    expect(store.list(APP)).toEqual([]);
    // what a drawing tool writes is kept: gradients, a style with classes, a use of its own symbols, a raster inside, a link to itself, an animation of a colour
    for (const good of [
      '<?xml version="1.0" encoding="UTF-8"?><!-- made by a tool --><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient><style><![CDATA[.a{fill:url(#g);stroke:#000}]]></style></defs><g class="a"><path d="M0 0h10v10z" fill="url(#g)"/><use xlink:href="#g"/></g></svg>',
      svg('<image href="data:image/png;base64,iVBORw0KGgo=" width="4" height="4"/><a href="#top"><text>R&amp;D</text></a><rect><animate attributeName="fill" from="red" to="blue" dur="1s"/></rect>'),
    ]) expect(store.add(APP, up('good.svg', Buffer.from(good)), {}).file, good).toMatch(/\.svg$/);
  });

  test('the label is the file’s name made readable, or the person’s own; the url names the project’s route', () => {
    expect(store.add(APP, up('clinic-front_door.jpg', JPEG), {}).label).toBe('clinic front door');
    const own = store.add(APP, up('a.png', PNG), { label: ' The waiting room ', alt: 'Chairs by a window' });
    expect([own.label, own.alt, own.url]).toEqual(['The waiting room', 'Chairs by a window', '/studio/projects/harbour/assets/photo2']);
  });
});

describe('keys', () => {
  for (const owner of [APP, SITE]) {
    test(`a key is never issued twice, even after the highest is removed (${owner.kind})`, () => {
      const keys = [1, 2, 3].map(() => store.add(owner, up('a.png', PNG), {}).key);
      expect(keys).toEqual(['photo1', 'photo2', 'photo3']);
      store.remove(owner, 'photo3');   // the highest goes: its number must not come back
      expect(store.add(owner, up('b.png', PNG), {}).key).toBe('photo4');
      store.remove(owner, 'photo1');
      expect(store.add(owner, up('c.png', PNG), {}).key).toBe('photo5');
      expect(store.list(owner).map((a) => a.key)).toEqual(['photo2', 'photo4', 'photo5']);
    });
  }

  test('the first logo is "logo"; a second image of that kind is a photo', () => {
    expect(store.add(SITE, up('logo.png', PNG), { kind: 'logo' }).key).toBe('logo');
    expect(store.add(SITE, up('logo2.png', PNG), { kind: 'logo' }).key).toBe('photo1');
  });

  test('an app has photos only: a logo asked for is a photo, so the `logo` key never comes back to leave a stale file in the app', () => {
    const a = store.add(APP, up('logo.png', PNG), { kind: 'logo' });
    expect([a.key, a.kind, a.file]).toEqual(['photo1', 'photo', 'photo1.png']);
    expect(store.add(APP, up('mark.svg', SVG), { kind: 'logo' }).key).toBe('photo2');
    expect(store.list(APP).every((x) => x.kind === 'photo')).toBe(true);
  });

  test('a store with a list from before the counter existed goes on after its highest key', () => {
    mkdirSync(path.join(roots.siteSpecs, SITE.slug), { recursive: true });
    writeFileSync(path.join(roots.siteSpecs, SITE.slug, 'assets.json'), JSON.stringify([{ key: 'photo7', kind: 'photo', label: '', alt: '', file: 'photo7.png' }]));
    expect(store.add(SITE, up('a.png', PNG), {}).key).toBe('photo8');
  });

  test('the two kinds keep their own folders: a website’s list beside its plan, an app’s in studio-data', () => {
    store.add(SITE, up('a.png', PNG), {});
    store.add(APP, up('a.png', PNG), {});
    expect(existsSync(path.join(roots.siteSpecs, 'ateliertejo', 'assets.json'))).toBe(true);
    expect(existsSync(path.join(roots.siteSpecs, 'ateliertejo', 'assets', 'photo1.png'))).toBe(true);
    expect(existsSync(path.join(roots.appAssets, 'harbour', 'index.json'))).toBe(true);
    expect(existsSync(path.join(roots.appAssets, 'harbour', 'photo1.png'))).toBe(true);
    expect(store.list(SITE).length).toBe(1);
    expect(store.list({ slug: 'other', kind: 'APP' })).toEqual([]);
  });

  test('sixty images is a project’s limit, in each kind’s own words', () => {
    for (const [owner, sentence] of [[APP, 'This project holds 60 images. Remove one first.'], [SITE, 'A site can hold 60 images; remove one first']] as const) {
      const dir = owner.kind === 'APP' ? path.join(roots.appAssets, owner.slug) : path.join(roots.siteSpecs, owner.slug);
      mkdirSync(dir, { recursive: true });
      const list = Array.from({ length: MAX_ASSETS }, (_, i) => ({ key: `photo${i + 1}`, kind: 'photo', label: '', alt: '', file: `photo${i + 1}.png` }));
      writeFileSync(path.join(dir, owner.kind === 'APP' ? 'index.json' : 'assets.json'), JSON.stringify(list));
      const e = refused(() => store.add(owner, up('a.png', PNG), {}));
      expect([e.getStatus(), e.message]).toEqual([400, sentence]);
      expect(store.list(owner)).toHaveLength(MAX_ASSETS);
    }
  });
});

describe('patch and file', () => {
  test('a label and a description can change; an unknown image and a wrong kind are refused', () => {
    store.add(APP, up('a.png', PNG), {});
    const p = store.patch(APP, 'photo1', { label: '  Front door ', alt: 'The door' });
    expect([p.label, p.alt]).toEqual(['Front door', 'The door']);
    expect(refused(() => store.patch(APP, 'photo9', { label: 'x' })).getStatus()).toBe(404);
    expect(refused(() => store.patch(APP, 'photo1', { kind: 'banner' })).getStatus()).toBe(400);
  });

  test('the file and its content type come from the project’s own list, and a key that is not a key is not found', () => {
    store.add(APP, up('a.png', PNG), {});
    store.add(APP, up('m.svg', SVG), {});
    const f = store.file(APP, 'photo1');
    expect(f.type).toBe('image/png');
    expect(readFileSync(f.abs).equals(PNG)).toBe(true);
    expect(store.file(APP, 'photo2').type).toBe('image/svg+xml');
    for (const key of ['photo9', '../index', 'index.json', 'Photo1']) expect(refused(() => store.file(APP, key)).getStatus()).toBe(404);
    expect(refused(() => store.file(SITE, 'photo1')).getStatus()).toBe(404);   // the other kind's store is empty
  });
});

describe('an image in use stays (409)', () => {
  const manifest = (frontend: unknown) => {
    mkdirSync(path.join(roots.specs, 'harbour'), { recursive: true });
    writeFileSync(path.join(roots.specs, 'harbour', 'harbour.manifest.json'), JSON.stringify({ app: { name: 'harbour' }, frontend }));
  };

  test('an app’s: the manifest names /media/<file>, and the message names the page by its title', () => {
    store.add(APP, up('a.png', PNG), {});
    store.add(APP, up('b.png', PNG), {});
    manifest({ pages: [{ id: 'patients', title: 'Patients', view: [] }, { id: 'today', title: 'Today {$clinic.name}', view: [{ el: 'card', image: '/media/photo1.png' }] }] });
    const e = refused(() => store.remove(APP, 'photo1'));
    expect([e.getStatus(), e.message]).toEqual([409, 'That image is used on Today. Ask for it to be replaced first.']);
    expect(store.list(APP).map((a) => a.key)).toEqual(['photo1', 'photo2']);   // nothing was removed
    expect(store.remove(APP, 'photo2')).toEqual({ ok: true });   // an image the manifest does not name goes
    expect(store.list(APP).map((a) => a.key)).toEqual(['photo1']);
    expect(existsSync(path.join(roots.appAssets, 'harbour', 'photo2.png'))).toBe(false);
  });

  test('an app’s: a page with no title is named by its id, and a reference outside the pages by “the app”', () => {
    store.add(APP, up('a.png', PNG), {});
    manifest({ pages: [{ id: 'front-desk', view: [{ image: '/media/photo1.png' }] }] });
    expect(refused(() => store.remove(APP, 'photo1')).message).toBe('That image is used on Front desk. Ask for it to be replaced first.');
    manifest({ pages: [], views: { hero: [{ image: '/media/photo1.png' }] } });
    expect(refused(() => store.remove(APP, 'photo1')).message).toBe('That image is used on the app. Ask for it to be replaced first.');
  });

  test('an app’s: an absolute URL that has /media/ in it is not the image; a manifest that does not read still holds it', () => {
    store.add(APP, up('a.png', PNG), {});
    manifest({ pages: [{ id: 'today', title: 'Today', view: [{ image: 'https://cdn.example.com/media/photo1.png' }] }] });
    expect(store.remove(APP, 'photo1')).toEqual({ ok: true });
    store.add(APP, up('b.png', PNG), {});
    writeFileSync(path.join(roots.specs, 'harbour', 'harbour.manifest.json'), '{ "frontend": { "pages": [ "/media/photo2.png" ');   // cut off
    expect(refused(() => store.remove(APP, 'photo2')).getStatus()).toBe(409);
  });

  test('a website’s: a plan section’s media, or the look’s logo, as before but with the status for a conflict', () => {
    const tejo = SITES.find((f) => f.slug === 'ateliertejo')!;
    for (let i = 0; i < 2; i++) store.add(SITE, up('a.png', PNG), {});
    store.add(SITE, up('logo.svg', SVG), { kind: 'logo' });
    const dir = path.join(roots.siteSpecs, SITE.slug);
    writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(tejo.plan));
    writeFileSync(path.join(dir, 'look.json'), JSON.stringify(tejo.look));
    const home = tejo.plan!.pages.find((p) => p.sections.some((s) => s.media.includes('asset:photo1')))!;
    const e = refused(() => store.remove(SITE, 'photo1'));
    expect([e.getStatus(), e.message]).toEqual([409, `That image is used on ${home.title}. Ask for it to be replaced first.`]);
    const logo = refused(() => store.remove(SITE, 'logo'));
    expect([logo.getStatus(), logo.message]).toEqual([409, 'That image is the site’s logo. Ask for another look or upload a new logo first.']);
    expect(store.list(SITE)).toHaveLength(3);
  });

  test('an image attached to a change that is waiting or running stays too: it is not in the manifest yet, and will be', () => {
    store.add(APP, up('a.png', PNG), {});
    store.add(APP, up('b.png', PNG), {});
    const e = refused(() => store.remove(APP, 'photo1', ['photo1']));
    expect([e.getStatus(), e.message]).toEqual([409, ASSET_PENDING]);
    expect(store.list(APP)).toHaveLength(2);
    expect(store.remove(APP, 'photo2', ['photo1'])).toEqual({ ok: true });   // only the one that was given to the change
    // the page it is on, once the manifest names it, is the better sentence
    manifest({ pages: [{ id: 'today', title: 'Today', view: [{ image: '/media/photo1.png' }] }] });
    expect(refused(() => store.remove(APP, 'photo1', ['photo1'])).message).toBe('That image is used on Today. Ask for it to be replaced first.');
    // a website's own rules are unchanged by it
    store.add(SITE, up('a.png', PNG), {});
    expect(store.remove(SITE, 'photo1', ['photo1'])).toEqual({ ok: true });
  });

  test('an image that is not there is a 404', () => {
    expect(refused(() => store.remove(APP, 'photo1')).getStatus()).toBe(404);
  });
});

describe('a change’s attachments', () => {
  test('the keys: none, or a list of at most six images of the project, each once', () => {
    for (let i = 0; i < 7; i++) store.add(APP, up('a.png', PNG), {});
    expect(store.parseKeys(APP, undefined)).toEqual([]);
    expect(store.parseKeys(APP, null)).toEqual([]);
    expect(store.parseKeys(APP, [])).toEqual([]);
    expect(store.parseKeys(APP, ['photo2', 'photo1', 'photo2'])).toEqual(['photo2', 'photo1']);
    const seven = refused(() => store.parseKeys(APP, ['photo1', 'photo2', 'photo3', 'photo4', 'photo5', 'photo6', 'photo7']));
    expect([seven.getStatus(), seven.message]).toEqual([400, 'Attach at most 6 images to one change.']);
    for (const bad of ['photo1', { 0: 'photo1' }, [1], [null]]) expect(refused(() => store.parseKeys(APP, bad)).getStatus()).toBe(400);
  });

  test('a key that is not one of the project’s images is a 422: the image was removed, or was never there', () => {
    store.add(APP, up('a.png', PNG), {});
    store.add(SITE, up('a.png', PNG), {});
    for (const keys of [['photo2'], ['photo1', 'photo2'], ['logo'], ['../photo1']]) {
      const e = refused(() => store.parseKeys(APP, keys));
      expect([e.getStatus(), e.message]).toEqual([422, ASSET_GONE]);
    }
    store.remove(APP, 'photo1');
    expect(refused(() => store.parseKeys(APP, ['photo1'])).getStatus()).toBe(422);
    expect(refused(() => store.parseKeys({ slug: 'harbour2', kind: 'APP' }, ['photo1'])).getStatus()).toBe(422);   // another project’s image
  });

  test('a job’s view names each image now, and one removed since reads “Removed image” with no url', () => {
    store.add(APP, up('clinic front.jpg', JPEG), {});
    store.add(APP, up('b.png', PNG), { label: 'Waiting room' });
    expect(store.forJob(APP, ['photo2', 'photo1'])).toEqual([
      { key: 'photo2', label: 'Waiting room', url: '/studio/projects/harbour/assets/photo2' },
      { key: 'photo1', label: 'clinic front', url: '/studio/projects/harbour/assets/photo1' },
    ]);
    store.remove(APP, 'photo1');
    expect(store.forJob(APP, ['photo1', 'photo2'])).toEqual([{ key: 'photo1', label: REMOVED_IMAGE }, { key: 'photo2', label: 'Waiting room', url: '/studio/projects/harbour/assets/photo2' }]);
    expect(store.forJob(APP, [])).toEqual([]);
  });

  test('assetKeys takes the strings a job stored and nothing else', () => {
    expect(assetKeys(['photo1', 'photo2'])).toEqual(['photo1', 'photo2']);
    expect(assetKeys(null)).toEqual([]);
    expect(assetKeys({ 0: 'photo1' })).toEqual([]);
    expect(assetKeys(['photo1', 7, null])).toEqual(['photo1']);
  });

  const jobDir = () => path.join(root, 'jobs', 'job1');
  const context = () => JSON.parse(readFileSync(path.join(jobDir(), 'assets.json'), 'utf8')) as ChangeContextAsset[];

  test('the change context: assets.json lists each image still in the store, in the order attached, with its path in the app', () => {
    store.add(APP, up('clinic front.jpg', JPEG), {});
    store.add(APP, up('mark.svg', SVG), {});
    store.add(APP, up('c.png', PNG), { alt: 'A chair' });
    store.remove(APP, 'photo2');   // gone before the job ran
    const file = store.writeContext(APP, ['photo3', 'photo2', 'photo1'], jobDir());
    expect(file).toBe(path.join(jobDir(), 'assets.json'));
    const list = context();
    expect(list.map((a) => [a.key, a.url, a.label, a.alt, a.width, a.height])).toEqual([
      ['photo3', '/media/photo3.png', 'c', 'A chair', 1, 1],
      ['photo1', '/media/photo1.jpg', 'clinic front', '', 32, 16],
    ]);
    for (const a of list) {
      expect(a.abs).toBe(path.join(roots.appAssets, 'harbour', path.basename(a.url)));
      expect(a.bytes).toBe(statSync(a.abs).size);
    }
  });

  test('no attachment, or none left in the store: no file and no flag', () => {
    expect(store.writeContext(APP, [], jobDir())).toBeNull();
    store.add(APP, up('a.png', PNG), {});
    store.remove(APP, 'photo1');
    expect(store.writeContext(APP, ['photo1'], jobDir())).toBeNull();
    expect(existsSync(path.join(jobDir(), 'assets.json'))).toBe(false);
  });

  test('the vision cap holds on that file: four are shown, an AVIF and an SVG are named only', () => {
    for (const [name, bytes] of [['a.jpg', JPEG], ['b.avif', AVIF], ['c.svg', SVG], ['d.png', PNG], ['e.jpg', JPEG], ['f.png', PNG], ['g.jpg', JPEG]] as const) store.add(APP, up(name, bytes), {});
    store.writeContext(APP, ['photo1', 'photo2', 'photo3', 'photo4', 'photo5', 'photo6'], jobDir());
    const { shown, named } = visionPicks(context());
    expect(shown).toHaveLength(MAX_VISION_IMAGES);
    expect(shown.map((a) => a.key)).toEqual(['photo1', 'photo4', 'photo5', 'photo6']);
    expect(named.map((a) => a.key)).toEqual(['photo2', 'photo3']);
    expect(shown.map((a) => a.mediaType)).toEqual(['image/jpeg', 'image/png', 'image/jpeg', 'image/png']);
  });
});

describe('the builder reads what the API wrote', () => {
  const jobDir = () => path.join(root, 'jobs', 'job3');

  test('assets.json is read back whole, and the agent is shown the first four pictures, as base64 of the files themselves', () => {
    for (const [name, bytes] of [['a.jpg', JPEG], ['b.png', PNG], ['c.jpg', JPEG], ['d.png', PNG], ['e.jpg', JPEG], ['f.jpg', JPEG]] as const) store.add(APP, up(name, bytes), {});
    const file = store.writeContext(APP, ['photo1', 'photo2', 'photo3', 'photo4', 'photo5', 'photo6'], jobDir())!;
    const attached = readAttached(file);
    expect(attached.map((a) => a.key)).toEqual(['photo1', 'photo2', 'photo3', 'photo4', 'photo5', 'photo6']);
    const { images, keys } = shownImages(attached);
    expect(keys).toEqual(['photo1', 'photo2', 'photo3', 'photo4']);
    expect(images.map((i) => i.mediaType)).toEqual(['image/jpeg', 'image/png', 'image/jpeg', 'image/png']);
    expect(Buffer.from(images[1].data, 'base64').equals(PNG)).toBe(true);
    const note = attachmentsNote(attached, keys);
    expect(note).toContain('photo2 · ‘b’ · 1×1 → use as /media/photo2.png (shown to you above, as image 2)');
    expect(note).toContain('photo5 · ‘e’ · 32×16 → use as /media/photo5.jpg (not shown to you)');   // the fifth is named only
  });

  test('a picture whose file went missing is named, not shown; no file, or one that is not the API’s, is nothing attached', () => {
    store.add(APP, up('a.jpg', JPEG), {});
    store.add(APP, up('b.png', PNG), {});
    const attached = readAttached(store.writeContext(APP, ['photo1', 'photo2'], jobDir())!);
    rmSync(attached[0].abs);
    const stderr = process.stderr.write;
    process.stderr.write = (() => true) as typeof process.stderr.write;   // the runner logs the picture it could not read
    try { expect(shownImages(attached).keys).toEqual(['photo2']); } finally { process.stderr.write = stderr; }
    expect(readAttached(undefined)).toEqual([]);
    expect(readAttached(path.join(root, 'no-such-file.json'))).toEqual([]);
    writeFileSync(path.join(root, 'junk.json'), '[{"key":"photo1","url":"https://x/y.png"}]');
    expect(readAttached(path.join(root, 'junk.json'))).toEqual([]);
  });

  test('the rule: a page may name only images of the project', () => {
    store.add(APP, up('a.jpg', JPEG), {});
    store.add(APP, up('b.png', PNG), {});
    const at = new Set(store.list(APP).map((u) => u.file));
    expect(mediaProblem('pages/today', { image: '/media/photo1.jpg', cards: [{ image: '/media/photo2.png' }] }, at)).toBeNull();
    expect(mediaProblem('pages/today', { image: 'unsplash:abc', other: 'https://cdn.example.com/media/x.png' }, at)).toBeNull();
    const problem = mediaProblem('pages/today', { image: '/media/photo9.jpg', again: '/media/photo9.jpg' }, at)!;
    expect(problem).toBe('pages/today: uses /media/photo9.jpg, but no image like that was uploaded (the uploaded images are /media/photo1.jpg, /media/photo2.png); use one of those, or no picture');
    expect(mediaProblem('views/hero', { image: '/media/nothing.png' }, new Set())).toContain('the uploaded images are none');
  });

  test('a build is held to the rule as a change is: in a project with no images at all, a page naming a /media file is refused', () => {
    const repo = path.join(root, 'repo-build');
    const none = uploadedFiles(repo, 'harbour');   // the files of the project's uploads, read as the run starts (pages-run.ts main, before it chooses build or change)
    expect(none.size).toBe(0);
    const problem = pieceMedia({ kind: 'page', name: 'home', json: { el: 'card', image: '/media/photo1.jpg' } }, none)!;
    expect(problem).toBe('pages/home: uses /media/photo1.jpg, but no image like that was uploaded (the uploaded images are none); use one of those, or no picture');
    expect(pieceMedia({ kind: 'view', name: 'hero', json: { image: '/media/photo1.jpg' } }, none)).toContain('view/hero: uses /media/photo1.jpg');
    expect(pieceMedia({ kind: 'page', name: 'home', json: { image: 'unsplash:abc' } }, none)).toBeNull();   // a picture that is not an upload is not this rule's
    expect(pieceMedia({ kind: 'page', name: 'home', json: { image: '/media/photo1.jpg' } }, null)).toBeNull();   // the rule is not on until the run has read the uploads
    new AssetsService({ ...roots, appAssets: path.join(repo, 'studio-data', 'assets') }).add(APP, up('a.jpg', JPEG), {});
    expect(pieceMedia({ kind: 'page', name: 'home', json: { image: '/media/photo1.jpg' } }, uploadedFiles(repo, 'harbour'))).toBeNull();   // an upload the project has is fine
  });

  test('appUploads reads the store where the API keeps it', () => {
    const repo = path.join(root, 'repo');
    const own = new AssetsService({ ...roots, appAssets: path.join(repo, 'studio-data', 'assets') });
    own.add(APP, up('a.jpg', JPEG), {});
    expect(appUploads(repo, 'harbour').map((u) => u.file)).toEqual(['photo1.jpg']);
    expect(appUploads(repo, 'nobody')).toEqual([]);
  });
});

describe('the app’s copy of its images', () => {
  const media = (slug = 'harbour') => path.join(roots.gen, slug, 'web', 'public', 'media');
  const app = () => mkdirSync(path.join(roots.gen, 'harbour', 'web', 'src'), { recursive: true });

  test('copies every image into the generated app’s public/media, and does it again without harm', () => {
    app();
    store.add(APP, up('a.png', PNG), {});
    store.add(APP, up('b.jpg', JPEG), {});
    store.syncAppMedia('harbour');
    expect(readdirSync(media()).sort()).toEqual(['photo1.png', 'photo2.jpg']);
    expect(readFileSync(path.join(media(), 'photo1.png')).equals(PNG)).toBe(true);
    const before = statSync(path.join(media(), 'photo1.png')).mtimeMs;
    store.syncAppMedia('harbour');
    expect(readdirSync(media()).sort()).toEqual(['photo1.png', 'photo2.jpg']);
    expect(statSync(path.join(media(), 'photo1.png')).mtimeMs).toBe(before);   // already there: not copied again
  });

  test('an image added later is copied, and one removed is no longer served', () => {
    app();
    store.add(APP, up('a.png', PNG), {});
    store.syncAppMedia('harbour');
    store.add(APP, up('b.jpg', JPEG), {});
    store.remove(APP, 'photo1');
    store.syncAppMedia('harbour');
    expect(readdirSync(media())).toEqual(['photo2.jpg']);
  });

  test('a list that names a file outside the folder (a hand-edited index) is copied by its own name only, and nothing is written outside public/media', () => {
    app();
    store.add(APP, up('a.png', PNG), {});
    const list = path.join(roots.appAssets, 'harbour', 'index.json');
    writeFileSync(list, JSON.stringify([{ ...JSON.parse(readFileSync(list, 'utf8'))[0], file: '../../escape/photo1.png' }]));
    store.syncAppMedia('harbour');
    expect(readdirSync(media())).toEqual(['photo1.png']);   // the name it is looked up by in the store
    expect(existsSync(path.join(roots.gen, 'harbour', 'web', 'escape'))).toBe(false);
    expect(existsSync(path.join(roots.gen, 'harbour', 'escape'))).toBe(false);
  });

  test('an SVG that does not pass is never in the app: not copied, and one copied before the rule is strict is taken out', () => {
    app();
    store.add(APP, up('m.svg', SVG), {});
    store.syncAppMedia('harbour');
    expect(readdirSync(media())).toEqual(['photo1.svg']);
    // a file on disk that the upload would have refused (stored by an older Studio, or edited by hand)
    const file = path.join(roots.appAssets, 'harbour', 'photo1.svg');
    writeFileSync(file, '<svg xmlns="http://www.w3.org/2000/svg"><a href="&#106;avascript:alert(1)"><rect/></a></svg>');
    store.syncAppMedia('harbour');
    expect(readdirSync(media())).toEqual([]);
    expect(existsSync(file)).toBe(true);   // the upload itself is kept: it is the person's, only the app's copy goes
  });

  test('regenerating the app leaves them: public/ is outside what the generator writes, and a re-created app gets them back', () => {
    app();
    store.add(APP, up('a.png', PNG), {});
    store.syncAppMedia('harbour');
    rmSync(path.join(roots.gen, 'harbour'), { recursive: true });   // app:create laid the project down again
    app();
    store.syncAppMedia('harbour');
    expect(readdirSync(media())).toEqual(['photo1.png']);
  });

  test('before the app exists nothing is made', () => {
    store.add(APP, up('a.png', PNG), {});
    store.syncAppMedia('harbour');
    expect(existsSync(path.join(roots.gen, 'harbour'))).toBe(false);
    app();
    store.syncAppMedia('nobody');   // another project: no app, no images
    expect(existsSync(media('nobody'))).toBe(false);
  });
});

describe('spec versions never hold an upload', () => {
  test('an app’s images live under studio-data, not under specs/, so a snapshot of the spec has none', () => {
    expect(path.relative(SPECS, APP_ASSETS).startsWith('..')).toBe(true);
    mkdirSync(path.join(roots.specs, 'harbour', 'modules'), { recursive: true });
    writeFileSync(path.join(roots.specs, 'harbour', 'README.md'), '# Harbour');
    writeFileSync(path.join(roots.specs, 'harbour', 'modules', '01-today.md'), '# Today');
    store.add(APP, up('a.png', PNG), {});
    const job = path.join(root, 'jobs', 'job2');
    mkdirSync(job, { recursive: true });
    expect(snapshotSpec('harbour', job, roots.specs)).toBe(true);
    const kept = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? kept(path.join(dir, e.name)).map((n) => `${e.name}/${n}`) : [e.name]));
    expect(kept(path.join(job, 'spec')).sort()).toEqual(['README.md', 'modules/01-today.md']);
  });
});

describe('the job view and the change request', () => {
  const row = (assets: unknown) => ({
    id: 'j1', number: 3, briefVersion: 1, status: 'QUEUED', phase: 'queued', kind: 'CHANGE', prompt: 'Put it on Today', approvedAt: null, ref: null, reply: null, needsSpec: null,
    unchanged: false, title: null, pagePath: '/today', costUsd: 0, turns: 0, billing: 'api-key', webPort: 1, apiPort: 2, error: null, startedAt: null, endedAt: null, createdAt: new Date(), assets,
  });
  const jobs = (extra: object = {}) => new JobsService({ ...extra } as never, {} as never, {} as never, {} as never, store);

  test('a job lists its attachments as the store has them, and “Removed image” once one is gone', () => {
    store.add(APP, up('clinic front.jpg', JPEG), {});
    store.add(APP, up('b.png', PNG), {});
    const j = jobs();
    expect(j.view(row(['photo1', 'photo2']) as never, 'harbour').assets).toEqual([
      { key: 'photo1', label: 'clinic front', url: '/studio/projects/harbour/assets/photo1' },
      { key: 'photo2', label: 'b', url: '/studio/projects/harbour/assets/photo2' },
    ]);
    store.remove(APP, 'photo1');
    expect(j.view(row(['photo1', 'photo2']) as never, 'harbour').assets[0]).toEqual({ key: 'photo1', label: 'Removed image' });
    expect(j.view(row(null) as never, 'harbour').assets).toEqual([]);   // a job from before attachments
  });

  /** A prisma with one passed build and nothing running, which records what is queued. */
  const prisma = () => {
    const made: Record<string, unknown>[] = [];
    const build = { id: 'b1', number: 1, briefVersion: 1, webPort: 5100, apiPort: 5101, kind: 'BUILD', status: 'PASSED' };
    const buildJob = {
      findFirst: async (q: { where: { kind?: string; status?: unknown }; select?: unknown }) => (q.where.kind === 'BUILD' ? build : q.where.status ? null : q.select ? { number: 1 } : build),
      create: async ({ data }: { data: Record<string, unknown> }) => { made.push(data); return { ...row(data.assets ?? null), ...data, id: 'j2', createdAt: new Date() }; },
      // the ports' own checks: the one build there is, and no other project on its ports
      count: async (q: { where: { kind?: string } }) => (q.where.kind === 'BUILD' ? 1 : 0),
    };
    // a website's change asks its brief which parts of the kit it was planned with: none here
    return { made, prisma: { buildJob, brief: { findFirst: async () => null } } };
  };
  const projects = (kind: 'APP' | 'SITE') => ({ find: async () => ({ id: 'p1', slug: 'harbour', kind }), touch: async () => undefined });
  const asks = (kind: 'APP' | 'SITE', p: ReturnType<typeof prisma>, extra?: unknown) =>
    new JobsService(p.prisma as never, projects(kind) as never, {} as never, {} as never, store).requestChange({ id: 'u1', role: 'ADMIN' } as never, 'harbour', 'Put it on Today', '/today', extra);

  test('a change request keeps its keys on the job and answers with them', async () => {
    store.add(APP, up('clinic front.jpg', JPEG), {});
    store.add(APP, up('b.png', PNG), {});
    const p = prisma();
    const job = await asks('APP', p, ['photo2', 'photo1', 'photo2']);
    expect(p.made).toHaveLength(1);
    expect(p.made[0].assets).toEqual(['photo2', 'photo1']);
    expect(job.assets.map((a) => [a.key, a.label])).toEqual([['photo2', 'b'], ['photo1', 'clinic front']]);
  });

  test('a request without assets (an older client) stores none', async () => {
    const p = prisma();
    const job = await asks('APP', p);
    expect('assets' in p.made[0]).toBe(false);
    expect(job.assets).toEqual([]);
  });

  test('an image that is gone is a 422, and no job is made', async () => {
    store.add(APP, up('a.png', PNG), {});
    const p = prisma();
    const e = await asks('APP', p, ['photo1', 'photo2']).then(() => null, (x: Error & { getStatus(): number }) => x);
    expect([e?.getStatus(), e?.message]).toEqual([422, ASSET_GONE]);
    expect(p.made).toEqual([]);
  });

  test('seven keys are refused before anything is looked up', async () => {
    const p = prisma();
    const e = await asks('APP', p, ['photo1', 'photo2', 'photo3', 'photo4', 'photo5', 'photo6', 'photo7']).then(() => null, (x: Error & { getStatus(): number }) => x);
    expect([e?.getStatus(), e?.message]).toEqual([400, 'Attach at most 6 images to one change.']);
    expect(p.made).toEqual([]);
  });

  test('a website’s change takes no keys: it reads the whole store', async () => {
    const p = prisma();
    await asks('SITE', p, ['photo9']);
    expect('assets' in p.made[0]).toBe(false);
  });

  test('a list of jobs reads the project’s images once, not once for each job', async () => {
    for (let i = 0; i < 3; i++) store.add(APP, up(`p${i}.png`, PNG), {});
    const rows = [row(['photo1']), row(['photo2', 'photo3']), row(null), row(['photo3'])].map((r, i) => ({ ...r, id: `j${i}`, number: i + 1 }));
    let reads = 0;
    const list = store.list.bind(store);
    store.list = (o) => { reads++; return list(o); };
    const j = new JobsService({ buildJob: { findMany: async () => rows } } as never, { find: async () => ({ id: 'p1', slug: 'harbour', kind: 'APP' }) } as never, {} as never, {} as never, store);
    const views = await j.list({ id: 'u1', role: 'ADMIN' } as never, 'harbour');
    expect(views.map((v) => v.assets.map((a) => a.key))).toEqual([['photo1'], ['photo2', 'photo3'], [], ['photo3']]);
    expect(reads).toBe(1);
    reads = 0;
    await new JobsService({ buildJob: { findMany: async () => [row(null)] } } as never, { find: async () => ({ id: 'p1', slug: 'harbour', kind: 'APP' }) } as never, {} as never, {} as never, store).list({ id: 'u1', role: 'ADMIN' } as never, 'harbour');
    expect(reads).toBe(0);   // no job has an attachment: nothing is read
  });

  test('the keys of images given to a change that is waiting or running are read from the jobs, once each', async () => {
    let asked: unknown;
    const j = new JobsService({ buildJob: { findMany: async (q: unknown) => { asked = q; return [{ assets: ['photo1', 'photo2'] }, { assets: ['photo2'] }, { assets: null }]; } } } as never, {} as never, {} as never, {} as never, store);
    expect(await j.attachedToRunning('p1')).toEqual(['photo1', 'photo2']);
    expect(asked).toMatchObject({ where: { projectId: 'p1', kind: 'CHANGE', status: { in: ['QUEUED', 'RUNNING'] } } });
  });
});

describe('what a generated app serves', () => {
  test('/media is sandboxed, in a new app (the chassis config it is copied from) and in a site (the kit, refreshed on every build)', async () => {
    for (const config of [chassis, sitekit]) expect(await config.headers!()).toEqual([{ source: '/media/:path*', headers: [{ key: 'Content-Security-Policy', value: 'sandbox' }] }]);
  });
});
