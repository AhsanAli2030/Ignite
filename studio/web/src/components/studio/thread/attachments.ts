'use client';

/**
 * The images attached to what the person is writing (the composer's "Add images", Kiln Composer "With context"): a website's
 * uploads, made at once to the site's assets (the plan, the build and the changes all read them), shown as chips until the
 * message goes. A chip is uploading, attached or failed (with the reason, and Try again); removing an attached one takes the
 * upload out of the site. Nothing the person did is lost: a refused or failed file leaves every other chip, and the words they
 * typed, as they were, and a failed file stays in its chip to be sent again.
 */
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { toast } from '@/components/kiln/toast';
import type { ComposerImage } from '@/components/kiln/composer';
import type { SiteAssetView } from '@/lib/mock/studio/site/schemas';
import { StudioError, useRemoveAsset, useSite, useUploadAsset } from '@/lib/studio/api';

/** What the API takes (studio/api site.service.ts) and its limit. */
export const IMAGE_TYPES = 'image/png,image/jpeg,image/webp,image/avif,image/svg+xml';
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const OK_TYPES = new Set(IMAGE_TYPES.split(','));

/** A first guess at what a file is: a logo when its name says so (or it's the first SVG), else a photo. */
const guessKind = (f: File, hasLogo: boolean): 'logo' | 'photo' => (!hasLogo && (/logo|wordmark|brand/i.test(f.name) || f.type === 'image/svg+xml') ? 'logo' : 'photo');
const labelOf = (f: File) => f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
/**
 * What the API refuses an upload for in its own words (studio/api site.service.ts, image-info.ts), each as the sentence Studio
 * says. Anything it says that is not here (a framework's, a proxy's) is never shown: the file "can't be used" is all the person
 * needs.
 */
const REFUSED: [RegExp, (name: string, m: RegExpExecArray) => string][] = [
  [/over 8 MB/i, (n) => `${n} is over 8 MB.`],
  [/Upload a PNG, JPG, WebP, AVIF or SVG/i, (n) => `${n} isn’t a PNG, JPG, WebP, AVIF or SVG image.`],
  [/SVG contains scripts/i, (n) => `${n} has scripts in it, so it can’t be used.`],
  [/looks damaged/i, (n) => `${n} looks damaged.`],
  [/Choose an image to upload/i, (n) => `${n} had nothing in it.`],
  [/can hold (\d+) images/i, (_, m) => `A site holds ${m[1]} images: remove one first.`],
];

/** Why a file could not be added, as one sentence for the person. `status`: the API's (0: it never answered). */
export function whyUpload(e: unknown, name: string): string {
  const status = e instanceof StudioError ? e.status : -1, said = e instanceof Error ? e.message : '';
  if (status === 400 || status === 415 || status === 422) {
    for (const [re, sentence] of REFUSED) { const m = re.exec(said); if (m) return sentence(name, m); }
    return `${name} can’t be used.`;
  }
  if (status === 0) return 'Studio’s server isn’t answering. Try again when it is back.';
  if (status === 408 || status === 504) return 'Studio took too long to save that image. Try again.';
  if (status === 413) return `${name} is over 8 MB.`;
  if (status === 403) return 'You can’t add images to this site.';
  if (status === 404) return 'This site isn’t here any more.';
  return 'Studio couldn’t save that image. Try again.';
}

/** Why an image could not be taken out of the site, as one sentence: the API refuses one a page or the look uses. */
export function whyRemove(e: unknown): string {
  const status = e instanceof StudioError ? e.status : -1, said = e instanceof Error ? e.message : '';
  if (status === 0) return 'Studio’s server isn’t answering. The image is still there.';
  if (status === 400 && /used on/.test(said)) return `That image is used on ${/used on (.+?)\./.exec(said)?.[1] ?? 'a page'}: ask for it to be replaced first.`;
  if (status === 400 && /logo/.test(said)) return 'That image is the site’s logo: ask for another look first.';
  if (status === 404) return 'That image was already gone.';
  return 'Studio couldn’t remove that image.';
}

/** A file refused before it is sent: not an image Studio can use, or too large. null: it goes. */
export function refuse(f: File): string | null {
  if (!OK_TYPES.has(f.type)) return `${f.name} isn’t a PNG, JPG, WebP, AVIF or SVG image.`;
  if (f.size > MAX_IMAGE_BYTES) return `${f.name} is over 8 MB.`;
  if (!f.size) return `${f.name} is empty.`;
  return null;
}

type Item = { id: number; file: File; state: 'uploading' | 'done' | 'failed'; asset?: SiteAssetView; why?: string };

export function useAttachments(slug: string, enabled: boolean) {
  const { data: site } = useSite(slug, false, enabled);
  const { mutateAsync: upload } = useUploadAsset(slug);
  const { mutateAsync: removeAsset } = useRemoveAsset(slug);
  const [items, setItems] = useState<Item[]>([]);
  const seq = useRef(0);
  const inflight = useRef(new Set<Promise<boolean>>());
  const logo = useRef(false);
  useLayoutEffect(() => { logo.current = !!site?.assets.some((a) => a.kind === 'logo') || items.some((i) => i.asset?.kind === 'logo'); });
  const set = useCallback((id: number, to: Partial<Item>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...to } : x))), []);

  const send = useCallback((item: Item, kind: 'logo' | 'photo') => {
    set(item.id, { state: 'uploading', why: undefined });
    const job = upload({ file: item.file, kind, label: labelOf(item.file) }).then(
      (asset) => { set(item.id, { state: 'done', asset }); return true; },
      (e) => { const why = whyUpload(e, item.file.name); set(item.id, { state: 'failed', why }); toast.error(why); return false; },
    );
    inflight.current.add(job);
    void job.finally(() => inflight.current.delete(job));
  }, [set, upload]);

  const add = useCallback((files: File[]) => {
    let hasLogo = logo.current;   // the first image that looks like a logo is the logo, even when several come at once
    for (const file of files) {
      const why = refuse(file);
      if (why) { toast.error(why); continue; }   // nothing is added: the others go on
      const item: Item = { id: ++seq.current, file, state: 'uploading' };
      const kind = guessKind(file, hasLogo);
      hasLogo ||= kind === 'logo';
      setItems((xs) => [...xs, item]);
      send(item, kind);
    }
  }, [send]);

  const retry = useCallback((id: number) => { const item = items.find((x) => x.id === id); if (item && item.state === 'failed') send(item, guessKind(item.file, logo.current)); }, [items, send]);
  const remove = useCallback((id: number) => {
    const item = items.find((x) => x.id === id);
    if (!item || item.state === 'uploading') return;
    if (!item.asset) { setItems((xs) => xs.filter((x) => x.id !== id)); return; }   // never attached: only the chip goes
    removeAsset(item.asset.key).then(
      () => setItems((xs) => xs.filter((x) => x.id !== id)),
      (e) => toast.error(whyRemove(e)),   // the chip stays: nothing is lost
    );
  }, [items, removeAsset]);

  const chips = useMemo<ComposerImage[]>(() => items.map((i) => ({
    key: String(i.id), name: i.file.name, state: i.state, why: i.why,
    onRemove: i.state === 'uploading' ? undefined : () => remove(i.id),
    onRetry: i.state === 'failed' ? () => retry(i.id) : undefined,
  })), [items, remove, retry]);

  return {
    chips,
    add,
    /** The message went: the attached images are Studio's now, and their chips go; one that failed stays to be tried again. */
    sent: useCallback(() => setItems((xs) => xs.filter((x) => x.state === 'failed')), []),
    /** Every upload under way has ended: true when each of them went (words that refer to an image go after it, and only then). */
    settled: useCallback(() => Promise.all([...inflight.current]).then((done) => done.every(Boolean)), []),
    /** An image is being added now (its chip is spinning). */
    busy: items.some((i) => i.state === 'uploading'),
  };
}
