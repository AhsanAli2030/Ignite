import { describe, expect, test } from 'bun:test';
import { StudioError } from '@/lib/studio/api';
import { MAX_IMAGE_BYTES, refuse, whyUpload, whyRemove } from './attachments';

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

describe('whyRemove: the API’s own sentence for a 409, as it wrote it (an app’s and a website’s alike)', () => {
  const said = (message: string) => whyRemove(new StudioError(message, 409));
  test('a page, the plan, the look or a change still being made uses it', () => {
    expect(said('That image is used on Home. Ask for it to be replaced first.')).toBe('That image is used on Home. Ask for it to be replaced first.');
    expect(said('That image is used on the app. Ask for it to be replaced first.')).toBe('That image is used on the app. Ask for it to be replaced first.');
    expect(said('That image is the site’s logo. Ask for another look or upload a new logo first.')).toBe('That image is the site’s logo. Ask for another look or upload a new logo first.');
    expect(said('That image is part of a change that is still being made. Wait for it to finish.')).toBe('That image is part of a change that is still being made. Wait for it to finish.');
  });
  test('an image already gone, nothing answering, anything else', () => {
    expect(whyRemove(new StudioError('No such image', 404))).toBe('That image was already gone.');
    expect(whyRemove(new StudioError('x', 0))).toBe('Studio’s server isn’t answering. The image is still there.');
    expect(whyRemove(new StudioError('boom', 500))).toBe('Studio couldn’t remove that image.');
    expect(whyRemove(new StudioError('', 409))).toBe('Studio couldn’t remove that image.');   // a conflict that says nothing is not shown as one
  });
});

describe('an app’s sentences are the design’s: nameless; a website’s name the file', () => {
  const said = (message: string, status = 400) => whyUpload(new StudioError(message, status), 'front.jpg', 'APP');
  test('what the API refuses, for an app', () => {
    expect(said('That image is over 8 MB')).toBe('That image is over 8 MB.');
    expect(said('Upload a PNG, JPG, WebP, AVIF or SVG image')).toBe('Use a PNG, JPG, WebP, AVIF or SVG image.');
    expect(said('This project holds 60 images. Remove one first.')).toBe('This project holds 60 images. Remove one first.');
    expect(said('That SVG contains scripts or embedded pages, so it can’t be used')).toBe('That image has scripts in it, so it can’t be used.');
    expect(said('Unexpected field')).toBe('That image can’t be used.');
    expect(said('x', 404)).toBe('This app isn’t here any more.');
  });
  test('the checks made before anything is sent', () => {
    const png = (over: { name?: string; type?: string; size?: number } = {}) => ({ name: 'front.jpg', type: 'image/jpeg', size: 1000, ...over }) as File;
    expect(refuse(png(), 'APP')).toBeNull();
    expect(refuse(png({ size: MAX_IMAGE_BYTES + 1 }), 'APP')).toBe('That image is over 8 MB.');
    expect(refuse(png({ type: 'text/plain' }), 'APP')).toBe('Use a PNG, JPG, WebP, AVIF or SVG image.');
    expect(refuse(png({ size: 0 }), 'APP')).toBe('That image is empty.');
    expect(refuse(png({ size: MAX_IMAGE_BYTES + 1 }))).toBe('front.jpg is over 8 MB.');   // a website's
    expect(refuse(png({ type: 'text/plain' }))).toBe('front.jpg isn’t a PNG, JPG, WebP, AVIF or SVG image.');
  });
});
