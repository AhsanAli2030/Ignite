import { describe, expect, test } from 'bun:test';
import { StudioError } from '@/lib/studio/api';
import { whyUpload, whyRemove } from './attachments';

describe('whyUpload: the API’s own sentences, each as a plain one; nothing a framework said', () => {
  const said = (message: string, status = 400) => whyUpload(new StudioError(message, status), 'logo.png');
  test('the ones site.service and image-info.ts say are mapped', () => {
    expect(said('That image is over 8 MB')).toBe('logo.png is over 8 MB.');
    expect(said('Upload a PNG, JPG, WebP, AVIF or SVG image', 415)).toBe('logo.png isn’t a PNG, JPG, WebP, AVIF or SVG image.');
    expect(said('That SVG contains scripts or embedded pages, so it can’t be used')).toBe('logo.png has scripts in it, so it can’t be used.');
    expect(said('That image looks damaged')).toBe('logo.png looks damaged.');
    expect(said('Choose an image to upload')).toBe('logo.png had nothing in it.');
  });
  test('the limit says the number the API said', () => {
    expect(said('A site can hold 60 images; remove one first')).toBe('A site holds 60 images: remove one first.');
    expect(said('A site can hold 25 images; remove one first')).toBe('A site holds 25 images: remove one first.');
  });
  test('anything else is its own sentence: the file can’t be used, never the framework’s words', () => {
    for (const [message, status] of [['Unexpected field', 400], ['Validation failed (expected size is less than 8388608)', 422], ['Bad Request Exception', 400]] as const) {
      expect(said(message, status)).toBe('logo.png can’t be used.');
    }
  });
  test('by status when the API said nothing useful', () => {
    expect(said('x', 0)).toBe('Studio’s server isn’t answering. Try again when it is back.');
    expect(said('PayloadTooLargeError: request entity too large', 413)).toBe('logo.png is over 8 MB.');
    expect(said('Internal server error', 500)).toBe('Studio couldn’t save that image. Try again.');
    expect(whyUpload(new TypeError('x'), 'logo.png')).toBe('Studio couldn’t save that image. Try again.');
  });
});

describe('whyRemove', () => {
  test('a page uses it: says which', () => {
    expect(whyRemove(new StudioError('That image is used on Home. Ask for it to be replaced in the plan first.', 400))).toBe('That image is used on Home: ask for it to be replaced first.');
  });
});
