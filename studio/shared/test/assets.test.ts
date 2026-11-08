import { describe, expect, test } from 'bun:test';
import {
  ASSET_GONE, MAX_ASSETS, MAX_VISION_BYTES, MAX_VISION_IMAGES, MAX_VISION_SIDE, TOO_MANY_ASSETS, assetKindOf, assetLabel, attachmentsNote, checkChangeKeys, checkUpload, isAssetRefusal, issueKey, mediaRefs, visionPicks,
  type ChangeContextAsset,
} from '../src';

/** What an attached image is to the page writers: which `/media/<file>` a text names, which images the agent is shown, and how the task says it. */
const img = (key: string, ext: string, over: Partial<ChangeContextAsset> = {}): ChangeContextAsset =>
  ({ key, url: `/media/${key}.${ext}`, label: key, alt: '', abs: `/store/${key}.${ext}`, bytes: 1000, ...over });

describe('mediaRefs', () => {
  test('the files a text names as /media/<file>, each once', () => {
    const text = JSON.stringify({ image: '/media/photo1.jpg', cards: [{ image: '/media/photo2.png' }, { image: '/media/photo1.jpg' }] });
    expect(mediaRefs(text)).toEqual(['photo1.jpg', 'photo2.png']);
  });
  test('a query or a hash is not part of the file', () => {
    expect(mediaRefs('"/media/logo.svg?v=2" "/media/photo3.webp#top"')).toEqual(['logo.svg', 'photo3.webp']);
  });
  test('the middle of a URL is not a path of the app', () => {
    expect(mediaRefs('"https://cdn.example.com/media/hero.jpg" "unsplash:abc" "/uploads/media/x.jpg"')).toEqual([]);
  });
  test('a /media/ with no file name is no reference', () => {
    expect(mediaRefs('"/media/" "/media/folder/" "/media"')).toEqual([]);
  });
});

describe('visionPicks', () => {
  test('PNG, JPEG, WebP and GIF are shown, in the order attached', () => {
    const { shown, named } = visionPicks([img('photo1', 'png'), img('photo2', 'jpg'), img('photo3', 'webp'), img('photo4', 'gif')]);
    expect(shown.map((a) => [a.key, a.mediaType])).toEqual([['photo1', 'image/png'], ['photo2', 'image/jpeg'], ['photo3', 'image/webp'], ['photo4', 'image/gif']]);
    expect(named).toEqual([]);
  });
  test('an AVIF and an SVG are named only', () => {
    const { shown, named } = visionPicks([img('photo1', 'avif'), img('logo', 'svg'), img('photo2', 'jpg')]);
    expect(shown.map((a) => a.key)).toEqual(['photo2']);
    expect(named.map((a) => a.key)).toEqual(['photo1', 'logo']);
  });
  test('at most four are shown; the rest are named, so the first four attached win', () => {
    const six = ['photo1', 'photo2', 'photo3', 'photo4', 'photo5', 'photo6'].map((k) => img(k, 'jpg'));
    const { shown, named } = visionPicks(six);
    expect(shown).toHaveLength(MAX_VISION_IMAGES);
    expect(shown.map((a) => a.key)).toEqual(['photo1', 'photo2', 'photo3', 'photo4']);
    expect(named.map((a) => a.key)).toEqual(['photo5', 'photo6']);
  });
  test('one over 3.75 MB is named, and does not take a place of the four', () => {
    const { shown, named } = visionPicks([img('photo1', 'jpg', { bytes: MAX_VISION_BYTES + 1 }), img('photo2', 'jpg', { bytes: MAX_VISION_BYTES })]);
    expect(shown.map((a) => a.key)).toEqual(['photo2']);
    expect(named.map((a) => a.key)).toEqual(['photo1']);
  });
  test('a side over 8000 px is named, not shown (the model’s API refuses it); an image of unknown size is shown', () => {
    const { shown, named } = visionPicks([
      img('photo1', 'jpg', { width: 1200, height: MAX_VISION_SIDE + 1 }), img('photo2', 'png', { width: MAX_VISION_SIDE + 1, height: 600 }),
      img('photo3', 'png', { width: MAX_VISION_SIDE, height: MAX_VISION_SIDE }), img('photo4', 'webp'),
    ]);
    expect(shown.map((a) => a.key)).toEqual(['photo3', 'photo4']);
    expect(named.map((a) => a.key)).toEqual(['photo1', 'photo2']);
  });
  test('an empty file and a name with no known extension are named', () => {
    const { shown, named } = visionPicks([img('photo1', 'jpg', { bytes: 0 }), img('photo2', 'tiff')]);
    expect(shown).toEqual([]);
    expect(named).toHaveLength(2);
  });
});

describe('attachmentsNote', () => {
  test('says each image’s label, size and path, and whether the agent sees it', () => {
    const list = [img('photo3', 'jpg', { label: 'clinic front', width: 1200, height: 800 }), img('logo', 'svg', { label: 'Harbour logo', alt: 'the anchor mark' })];
    const note = attachmentsNote(list, ['photo3']);
    expect(note).toContain('Images the person attached:');
    expect(note).toContain('photo3 · ‘clinic front’ · 1200×800 → use as /media/photo3.jpg (shown to you above, as image 1)');
    expect(note).toContain('logo · ‘Harbour logo’ · the anchor mark → use as /media/logo.svg (not shown to you)');
  });
  test('nothing attached: no section', () => {
    expect(attachmentsNote([])).toBe('');
  });
});

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

/** What the API and the mock both decide about an upload and a request: one set of functions, so they cannot drift. */
describe('checkUpload', () => {
  test('an image by its bytes is let through, with what they say', () => {
    const r = checkUpload({ size: PNG.length, buffer: PNG }, 0, 'APP');
    expect(isAssetRefusal(r)).toBe(false);
    expect(r).toMatchObject({ info: { ok: true, ext: 'png', width: 1, height: 1 } });
  });
  test('nothing, too big, not an image: 400 in the API’s sentences', () => {
    expect(checkUpload(undefined, 0, 'APP')).toEqual({ status: 400, message: 'Choose an image to upload' });
    expect(checkUpload({ size: 0, buffer: Buffer.alloc(0) }, 0, 'APP')).toEqual({ status: 400, message: 'Choose an image to upload' });
    expect(checkUpload({ size: 8 * 1024 * 1024 + 1, buffer: PNG }, 0, 'APP')).toEqual({ status: 400, message: 'That image is over 8 MB' });
    expect(checkUpload({ size: 40, buffer: Buffer.from('this is not an image, only some plain text') }, 0, 'APP')).toEqual({ status: 400, message: 'Upload a PNG, JPG, WebP, AVIF or SVG image' });
  });
  test('sixty is the limit, in a website’s words and an app’s', () => {
    expect(checkUpload({ size: PNG.length, buffer: PNG }, MAX_ASSETS - 1, 'SITE')).toMatchObject({ info: { ok: true } });
    expect(checkUpload({ size: PNG.length, buffer: PNG }, MAX_ASSETS, 'SITE')).toEqual({ status: 400, message: 'A site can hold 60 images; remove one first' });
    expect(checkUpload({ size: PNG.length, buffer: PNG }, MAX_ASSETS, 'APP')).toEqual({ status: 400, message: 'This project holds 60 images. Remove one first.' });
  });
});

describe('assetKindOf', () => {
  test('a website may have a logo; an app has photos only, so its `logo` key never comes back to leave a stale file', () => {
    expect(assetKindOf('logo', 'SITE')).toBe('logo');
    expect(assetKindOf('logo', 'APP')).toBe('photo');
    for (const asked of ['photo', 'banner', undefined, 7]) for (const project of ['APP', 'SITE'] as const) expect(assetKindOf(asked, project)).toBe('photo');
  });
});

describe('issueKey', () => {
  test('the first logo is "logo"; any other image is the number after the highest ever issued', () => {
    expect(issueKey([], 0, 'logo')).toEqual({ key: 'logo', seen: 0 });
    expect(issueKey(['logo'], 0, 'logo')).toEqual({ key: 'photo1', seen: 1 });
    expect(issueKey(['photo1', 'photo2'], 2, 'photo')).toEqual({ key: 'photo3', seen: 3 });
  });
  test('a number that was removed is not handed out again: `seen` is ahead of what is left', () => {
    expect(issueKey(['photo1'], 3, 'photo')).toEqual({ key: 'photo4', seen: 4 });
  });
  test('a list from before the counter existed goes on after its highest key', () => {
    expect(issueKey(['photo7'], 0, 'photo')).toEqual({ key: 'photo8', seen: 8 });
  });
});

describe('assetLabel', () => {
  test('the person’s words, else the file’s name made readable, else the key', () => {
    expect(assetLabel('  The waiting room ', 'x.png', 'photo1')).toBe('The waiting room');
    expect(assetLabel(undefined, 'clinic-front_door.jpg', 'photo1')).toBe('clinic front door');
    expect(assetLabel('', '<script>.png', 'photo2')).toBe('script');
    expect(assetLabel('   ', '', 'photo3')).toBe('photo3');
    expect(assetLabel(7, '***.png', 'photo4')).toBe('photo4');
    expect(assetLabel(undefined, `${'long '.repeat(60)}.png`, 'photo5').length).toBeLessThanOrEqual(120);
  });
});

describe('checkChangeKeys', () => {
  const have = ['photo1', 'photo2', 'photo3', 'photo4', 'photo5', 'photo6', 'photo7'];
  test('none, or a list of the project’s images, each once', () => {
    for (const none of [undefined, null, []]) expect(checkChangeKeys(none, have)).toEqual([]);
    expect(checkChangeKeys(['photo2', 'photo1', 'photo2'], have)).toEqual(['photo2', 'photo1']);
  });
  test('seven is 400 in the sentence the composer shows', () => {
    expect(checkChangeKeys(have, have)).toEqual({ status: 400, message: 'Attach at most 6 images to one change.' });
    expect(TOO_MANY_ASSETS).toBe('Attach at most 6 images to one change.');
  });
  test('a key that is not the project’s is 422; not a list of strings is 400', () => {
    expect(checkChangeKeys(['photo1', 'photo9'], have)).toEqual({ status: 422, message: ASSET_GONE });
    for (const bad of ['photo1', { 0: 'photo1' }, [1], [null]]) expect(checkChangeKeys(bad, have)).toMatchObject({ status: 400 });
  });
});
