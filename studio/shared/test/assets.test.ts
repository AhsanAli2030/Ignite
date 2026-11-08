import { describe, expect, test } from 'bun:test';
import { MAX_VISION_BYTES, MAX_VISION_IMAGES, attachmentsNote, mediaRefs, visionPicks, type ChangeContextAsset } from '../src';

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
