'use client';

/**
 * The images attached to what the person is writing (the composer's "Add images", Kiln Composer "With context"): the project's
 * uploads, made at once to its images (a website's plan, build and changes read them all; an app's change names the ones it
 * carries), shown as chips until the message goes. A chip is uploading, attached or failed (with the reason, and Try again);
 * removing an attached one takes the upload out of the project. Nothing the person did is lost: a refused or failed file leaves
 * every other chip, and the words they typed, as they were, and a failed file stays in its chip to be sent again; a message that
 * could not be started gives its chips back (`restore`), minus any image that is gone.
 */
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { toast } from '@/components/kiln/toast';
import type { ComposerImage } from '@/components/kiln/composer';
import type { AssetView, ChangeAsset } from 'studio-shared';
import { StudioError, useAssets, useRemoveAsset, useUploadAsset } from '@/lib/studio/api';

/** What the API takes (studio/api assets.service.ts) and its limit. */
export const IMAGE_TYPES = 'image/png,image/jpeg,image/webp,image/avif,image/svg+xml';
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const OK_TYPES = new Set(IMAGE_TYPES.split(','));

/** What the images are attached to: an app's change names the ones it carries; a website reads them all. */
export type AttachKind = 'APP' | 'SITE';

/** A first guess at what a file is: a logo when its name says so (or it's the first SVG), else a photo. */
const guessKind = (f: File, hasLogo: boolean): 'logo' | 'photo' => (!hasLogo && (/logo|wordmark|brand/i.test(f.name) || f.type === 'image/svg+xml') ? 'logo' : 'photo');
const labelOf = (f: File) => f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
/** Who a sentence is about: a website's names the file; an app's is the design's (live.html), "That image". */
const who = (name: string, kind: AttachKind) => (kind === 'APP' ? 'That image' : name);
const NOT_AN_IMAGE = (name: string, kind: AttachKind) => (kind === 'APP' ? 'Use a PNG, JPG, WebP, AVIF or SVG image.' : `${name} isn’t a PNG, JPG, WebP, AVIF or SVG image.`);
/**
 * What the API refuses an upload for in its own words (studio/api assets.service.ts, shared image-info.ts), each as the sentence Studio
 * says. Anything it says that is not here (a framework's, a proxy's) is never shown: the file "can't be used" is all the person
 * needs.
 */
const REFUSED: [RegExp, (name: string, kind: AttachKind, m: RegExpExecArray) => string][] = [
  [/over 8 MB/i, (n, k) => `${who(n, k)} is over 8 MB.`],
  [/Upload a PNG, JPG, WebP, AVIF or SVG/i, NOT_AN_IMAGE],
  [/SVG contains scripts/i, (n, k) => `${who(n, k)} has scripts in it, so it can’t be used.`],
  [/looks damaged/i, (n, k) => `${who(n, k)} looks damaged.`],
  [/Choose an image to upload/i, (n, k) => `${who(n, k)} had nothing in it.`],
  [/A site can hold (\d+) images/i, (_n, _k, m) => `A site holds ${m[1]} images: remove one first.`],
  [/This project holds (\d+) images/i, (_n, _k, m) => `This project holds ${m[1]} images. Remove one first.`],
];

/** Why a file could not be added, as one sentence for the person. `status`: the API's (0: it never answered). */
export function whyUpload(e: unknown, name: string, kind: AttachKind = 'SITE'): string {
  const status = e instanceof StudioError ? e.status : -1, said = e instanceof Error ? e.message : '';
  if (status === 400 || status === 415 || status === 422) {
    for (const [re, sentence] of REFUSED) { const m = re.exec(said); if (m) return sentence(name, kind, m); }
    return `${who(name, kind)} can’t be used.`;
  }
  if (status === 0) return 'Studio’s server isn’t answering. Try again when it is back.';
  if (status === 408 || status === 504) return 'Studio took too long to save that image. Try again.';
  if (status === 413) return `${who(name, kind)} is over 8 MB.`;
  if (status === 403) return `You can’t add images to this ${kind === 'APP' ? 'app' : 'site'}.`;
  if (status === 404) return `This ${kind === 'APP' ? 'app' : 'site'} isn’t here any more.`;
  return 'Studio couldn’t save that image. Try again.';
}

/** Why an image could not be taken out of the project, as one sentence: the API (409) refuses one a page, the plan or the look uses. */
export function whyRemove(e: unknown): string {
  const status = e instanceof StudioError ? e.status : -1, said = e instanceof Error ? e.message : '';
  if (status === 0) return 'Studio’s server isn’t answering. The image is still there.';
  if (status === 409 && /used on/.test(said)) return `That image is used on ${/used on (.+?)\./.exec(said)?.[1] ?? 'a page'}: ask for it to be replaced first.`;
  if (status === 409 && /logo/.test(said)) return 'That image is the site’s logo: ask for another look first.';
  if (status === 404) return 'That image was already gone.';
  return 'Studio couldn’t remove that image.';
}

/** A file refused before it is sent: not an image Studio can use, or too large. null: it goes. */
export function refuse(f: File, kind: AttachKind = 'SITE'): string | null {
  if (!OK_TYPES.has(f.type)) return NOT_AN_IMAGE(f.name, kind);
  if (f.size > MAX_IMAGE_BYTES) return `${who(f.name, kind)} is over 8 MB.`;
  if (!f.size) return `${who(f.name, kind)} is empty.`;
  return null;
}

type Item = { id: number; file: File; state: 'uploading' | 'done' | 'failed'; asset?: AssetView; why?: string };

/** What a message takes with it: the attached images (an app's change names their keys; the thread shows each one's label and opens its url); `items` is what `restore` puts back. */
export type Taken = { images: ChangeAsset[]; items: Item[] };

/** `kind`: what the project is (undefined while it loads: nothing is offered then). A website's logo is a guess from the file; an app has photos only. */
export function useAttachments(slug: string, kind: AttachKind | undefined) {
  const attaches: AttachKind = kind ?? 'SITE';
  const { data: stored, refetch } = useAssets(slug, kind === 'SITE');   // a website's logo may be there already
  const { mutateAsync: upload } = useUploadAsset(slug);
  const { mutateAsync: removeAsset } = useRemoveAsset(slug);
  // the chips: `now` is the truth, read at once by `take` (a message that waited for an upload goes in the microtask after it ended, before React has drawn it); `items` is what is drawn
  const [items, setItems] = useState<Item[]>([]);
  const now = useRef<Item[]>([]);
  const commit = useCallback((to: (xs: Item[]) => Item[]) => { now.current = to(now.current); setItems(now.current); }, []);
  const seq = useRef(0);
  const inflight = useRef(new Set<Promise<boolean>>());
  const logo = useRef(false);
  useLayoutEffect(() => { logo.current = attaches === 'APP' || !!stored?.some((a) => a.kind === 'logo') || items.some((i) => i.asset?.kind === 'logo'); });
  const set = useCallback((id: number, to: Partial<Item>) => commit((xs) => xs.map((x) => (x.id === id ? { ...x, ...to } : x))), [commit]);

  const send = useCallback((item: Item, as: 'logo' | 'photo') => {
    set(item.id, { state: 'uploading', why: undefined });
    const job = upload({ file: item.file, kind: as, label: labelOf(item.file) }).then(
      (asset) => { set(item.id, { state: 'done', asset }); return true; },
      (e) => { const why = whyUpload(e, item.file.name, attaches); set(item.id, { state: 'failed', why }); toast.error(why); return false; },
    );
    inflight.current.add(job);
    void job.finally(() => inflight.current.delete(job));
  }, [set, upload, attaches]);

  const add = useCallback((files: File[]) => {
    let hasLogo = logo.current;   // the first image that looks like a logo is the logo, even when several come at once
    for (const file of files) {
      const why = refuse(file, attaches);
      if (why) { toast.error(why); continue; }   // nothing is added: the others go on
      const item: Item = { id: ++seq.current, file, state: 'uploading' };
      const as = guessKind(file, hasLogo);
      hasLogo ||= as === 'logo';
      commit((xs) => [...xs, item]);
      send(item, as);
    }
  }, [send, attaches, commit]);

  const retry = useCallback((id: number) => { const item = now.current.find((x) => x.id === id); if (item && item.state === 'failed') send(item, guessKind(item.file, logo.current)); }, [send]);
  const remove = useCallback((id: number) => {
    const item = now.current.find((x) => x.id === id);
    if (!item || item.state === 'uploading') return;
    if (!item.asset) { commit((xs) => xs.filter((x) => x.id !== id)); return; }   // never attached: only the chip goes
    removeAsset(item.asset.key).then(
      () => commit((xs) => xs.filter((x) => x.id !== id)),
      (e) => toast.error(whyRemove(e)),   // the chip stays: nothing is lost
    );
  }, [removeAsset, commit]);

  const chips = useMemo<ComposerImage[]>(() => items.map((i) => ({
    key: String(i.id), name: i.file.name, state: i.state, why: i.why,
    onRemove: i.state === 'uploading' ? undefined : () => remove(i.id),
    onRetry: i.state === 'failed' ? () => retry(i.id) : undefined,
  })), [items, remove, retry]);

  /** The message goes: the attached images' chips go with it (one that failed, or is still being added, stays); what it takes is returned. */
  const take = useCallback((): Taken => {
    const taken = now.current.filter((x) => x.state === 'done' && x.asset);
    if (taken.length) commit((xs) => xs.filter((x) => !taken.includes(x)));
    return { images: taken.map((x) => ({ key: x.asset!.key, label: x.asset!.label || x.file.name, url: x.asset!.url })), items: taken };
  }, [commit]);

  /**
   * The message could not be started: its chips come back, so nothing the person attached is lost. `gone`: an image was reported gone (the
   * 422), so the project's images are read again and the chips of those that are not there any more go; the rest stay.
   */
  const restore = useCallback(async (taken: Taken, gone = false) => {
    commit((xs) => [...taken.items, ...xs.filter((x) => !taken.items.includes(x))]);
    if (!gone) return;
    const list = (await refetch()).data;
    if (!list) return;   // the list could not be read: every chip stays, and the person sends again
    const have = new Set(list.map((a) => a.key));
    commit((xs) => xs.filter((x) => !(taken.items.includes(x) && x.asset && !have.has(x.asset.key))));
  }, [refetch, commit]);

  return {
    chips,
    add,
    take,
    restore,
    /** The message went and nothing hangs on it: the attached images are Studio's now, and their chips go. */
    sent: useCallback(() => { take(); }, [take]),
    /** Every upload under way has ended: true when each of them went (words that refer to an image go after it, and only then). */
    settled: useCallback(() => Promise.all([...inflight.current]).then((done) => done.every(Boolean)), []),
    /** An image is being added now (its chip is spinning). */
    busy: items.some((i) => i.state === 'uploading'),
  };
}
