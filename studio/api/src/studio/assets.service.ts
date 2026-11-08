import { BadRequestException, ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { APP_ASSETS, GEN, SITE_SPECS, SPECS } from './paths';
import { readSiteLook, readSitePlan } from './site/site-disk';
import {
  ASSET_GONE, MAX_ASSETS, MAX_ASSET_BYTES, MAX_CHANGE_ASSETS, REMOVED_IMAGE, imageInfo, mediaRefs, mediaUrl, siteAssetSchema,
  type AssetView, type ChangeAsset, type ChangeContextAsset, type SiteAsset,
} from './shared';

/** Whose images: a project, by its slug and kind. */
export type AssetOwner = { slug: string; kind: 'APP' | 'SITE' };
/** Where each kind keeps its things on disk (a test gives its own). */
export type AssetRoots = { siteSpecs: string; appAssets: string; specs: string; gen: string };
type Upload = { originalname: string; size: number; buffer: Buffer };

const ROOTS: AssetRoots = { siteSpecs: SITE_SPECS, appAssets: APP_ASSETS, specs: SPECS, gen: GEN };
const KEY = /^[a-z][a-z0-9-]*$/;
const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml' };
const atomic = (file: string, text: string) => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, text);
  renameSync(`${file}.tmp`, file);
};

/** The keys a job stored (`BuildJob.assets`): the strings in it, whatever else it holds. */
export const assetKeys = (stored: unknown): string[] => (Array.isArray(stored) ? stored.filter((k): k is string => typeof k === 'string') : []);

/**
 * A project's images, for a website and an app alike (spec §11.7, item 3): the uploads a person adds from the composer. They belong
 * to the project, not to a brief version or a job, so attaching an image never unapproves a brief. A website keeps them in its
 * `site-specs/<slug>` folder (`assets.json` and `assets/`); an app keeps them in `studio-data/assets/<slug>` (`index.json` and the
 * files), which is runtime state and never under `specs/`: a spec version and the generator never see an upload.
 *
 * Plain disk reads and writes, no Prisma, so a test builds it on temp folders. It is not `@Injectable`: Nest builds it with no
 * arguments, and the default roots are the repo's.
 */
export class AssetsService {
  constructor(private readonly roots: AssetRoots = ROOTS) {}

  /* ---------- on disk ---------- */

  private layout(o: AssetOwner) {
    const dir = o.kind === 'SITE' ? path.join(this.roots.siteSpecs, o.slug) : path.join(this.roots.appAssets, o.slug);
    return o.kind === 'SITE'
      ? { list: path.join(dir, 'assets.json'), seq: path.join(dir, 'assets.seq'), files: path.join(dir, 'assets') }
      : { list: path.join(dir, 'index.json'), seq: path.join(dir, 'index.seq'), files: dir };
  }

  list(o: AssetOwner): SiteAsset[] {
    try {
      return z.array(siteAssetSchema).parse(JSON.parse(readFileSync(this.layout(o).list, 'utf8')));
    } catch {
      return [];
    }
  }

  private save(o: AssetOwner, list: SiteAsset[]) {
    atomic(this.layout(o).list, JSON.stringify(list, null, 2));
  }

  /** The file of an upload, inside the project's own folder whatever the list says. */
  private fileOf(o: AssetOwner, a: SiteAsset) {
    return path.join(this.layout(o).files, path.basename(a.file));
  }

  /** The number after the highest `photo<N>` ever issued, kept beside the list so a removed image's key is never handed out again. */
  private nextPhoto(o: AssetOwner, list: SiteAsset[]) {
    let seen = 0;
    try { seen = Number(readFileSync(this.layout(o).seq, 'utf8')) || 0; } catch { /* none yet */ }
    const highest = Math.max(seen, 0, ...list.map((a) => Number(/^photo(\d+)$/.exec(a.key)?.[1] ?? 0)));
    atomic(this.layout(o).seq, String(highest + 1));
    return highest + 1;
  }

  /* ---------- as the UI reads them ---------- */

  view(o: AssetOwner, a: SiteAsset): AssetView {
    return { ...a, url: `/studio/projects/${o.slug}/assets/${a.key}` };
  }

  views(o: AssetOwner): AssetView[] {
    return this.list(o).map((a) => this.view(o, a));
  }

  /* ---------- uploads ---------- */

  add(o: AssetOwner, file: Upload | undefined, meta: { kind?: unknown; label?: unknown; alt?: unknown }): AssetView {
    if (!file?.buffer?.length) throw new BadRequestException('Choose an image to upload');
    if (file.size > MAX_ASSET_BYTES) throw new BadRequestException('That image is over 8 MB');
    const info = imageInfo(file.buffer);
    if (info.ok === false) throw new BadRequestException(info.why);
    const list = this.list(o);
    if (list.length >= MAX_ASSETS) throw new BadRequestException(o.kind === 'SITE' ? `A site can hold ${MAX_ASSETS} images; remove one first` : `This project holds ${MAX_ASSETS} images. Remove one first.`);
    const kind = meta.kind === 'logo' ? 'logo' : 'photo';
    const key = kind === 'logo' && !list.some((a) => a.key === 'logo') ? 'logo' : `photo${this.nextPhoto(o, list)}`;
    const name = String(file.originalname ?? '').replace(/\.[^.]*$/, '').replace(/[-_]+/g, ' ').replace(/[^\p{L}\p{N} .,'&()]/gu, '').trim().slice(0, 120);
    const asset: SiteAsset = {
      key, kind, file: `${key}.${info.ext}`,
      label: (typeof meta.label === 'string' && meta.label.trim() ? meta.label.trim().slice(0, 120) : name) || key,
      alt: typeof meta.alt === 'string' ? meta.alt.trim().slice(0, 300) : '',
      ...(info.width ? { width: info.width } : {}), ...(info.height ? { height: info.height } : {}),
    };
    mkdirSync(this.layout(o).files, { recursive: true });
    writeFileSync(this.fileOf(o, asset), file.buffer);
    this.save(o, [...list, asset]);
    return this.view(o, asset);
  }

  patch(o: AssetOwner, key: string, body: { label?: unknown; alt?: unknown; kind?: unknown }): AssetView {
    const list = this.list(o);
    const i = list.findIndex((a) => a.key === key);
    if (i < 0) throw new NotFoundException('No such image');
    if (body.kind !== undefined && body.kind !== 'logo' && body.kind !== 'photo') throw new BadRequestException('An image is a logo or a photo');
    const next: SiteAsset = {
      ...list[i],
      ...(typeof body.label === 'string' ? { label: body.label.trim().slice(0, 120) } : {}),
      ...(typeof body.alt === 'string' ? { alt: body.alt.trim().slice(0, 300) } : {}),
      ...(body.kind === 'logo' || body.kind === 'photo' ? { kind: body.kind } : {}),
    };
    list[i] = next;
    this.save(o, list);
    return this.view(o, next);
  }

  /** Removes an upload, unless a page (an app's) or the plan or look (a website's) still shows it: 409. */
  remove(o: AssetOwner, key: string) {
    const list = this.list(o);
    const a = list.find((x) => x.key === key);
    if (!a) throw new NotFoundException('No such image');
    const used = o.kind === 'SITE' ? this.siteUse(o, a) : this.appUse(o, a);
    if (used) throw new ConflictException(used);
    rmSync(this.fileOf(o, a), { force: true });
    this.save(o, list.filter((x) => x.key !== key));
    return { ok: true as const };
  }

  /** Why a website's image can't go (its sentence), or null: a plan section's media, or the look's logo. */
  private siteUse(o: AssetOwner, a: SiteAsset): string | null {
    const usedOn = readSitePlan(o.slug, this.roots.siteSpecs)?.pages.find((pg) => pg.sections.some((s) => s.media.includes(`asset:${a.key}`)));
    if (usedOn) return `That image is used on ${usedOn.title}. Ask for it to be replaced first.`;
    if (readSiteLook(o.slug, this.roots.siteSpecs)?.logo.asset === a.key) return 'That image is the site’s logo. Ask for another look or upload a new logo first.';
    return null;
  }

  /** Why an app's image can't go (its sentence), or null: the manifest's text names `/media/<file>`; the page is the first whose JSON does. */
  private appUse(o: AssetOwner, a: SiteAsset): string | null {
    let text: string;
    try { text = readFileSync(path.join(this.roots.specs, o.slug, `${o.slug}.manifest.json`), 'utf8'); } catch { return null; }
    if (!mediaRefs(text).includes(a.file)) return null;
    let on = 'the app';
    try {
      const pages = (JSON.parse(text)?.frontend?.pages ?? []) as { id: string; title?: unknown }[];
      const page = pages.find((p) => mediaRefs(JSON.stringify(p)).includes(a.file));
      if (page) on = pageTitle(page.title, page.id);
    } catch { /* a manifest that does not read: the image is still named in it */ }
    return `That image is used on ${on}. Ask for it to be replaced first.`;
  }

  /** An upload's file and content type, for Studio's own pages. */
  file(o: AssetOwner, key: string) {
    if (!KEY.test(key)) throw new NotFoundException('No such image');
    const a = this.list(o).find((x) => x.key === key);
    const abs = a && this.fileOf(o, a);
    if (!a || !abs || !existsSync(abs)) throw new NotFoundException('No such image');
    return { abs, type: TYPES[path.extname(a.file).slice(1).toLowerCase()] ?? 'application/octet-stream' };
  }

  /* ---------- a change's attachments ---------- */

  /**
   * The keys a change request names, checked: none, or a list of at most six, each an image of the project. A key that is not is the 422
   * (the image was removed since it was attached, in another tab say): the request is not made.
   */
  parseKeys(o: AssetOwner, raw: unknown): string[] {
    if (raw === undefined || raw === null) return [];
    if (!Array.isArray(raw) || raw.some((k) => typeof k !== 'string')) throw new BadRequestException('assets is a list of image keys');
    const keys = [...new Set(raw as string[])];
    if (keys.length > MAX_CHANGE_ASSETS) throw new BadRequestException(`Attach at most ${MAX_CHANGE_ASSETS} images to one change.`);
    const have = new Set(this.list(o).map((a) => a.key));
    if (keys.some((k) => !have.has(k))) throw new UnprocessableEntityException(ASSET_GONE);
    return keys;
  }

  /** A job's attachments as its view lists them: each key's label and url now; an image since removed reads "Removed image", with no url. */
  forJob(o: AssetOwner, keys: string[]): ChangeAsset[] {
    if (!keys.length) return [];
    const list = this.list(o);
    return keys.map((key) => {
      const a = list.find((x) => x.key === key);
      return a ? { key, label: a.label || key, url: this.view(o, a).url } : { key, label: REMOVED_IMAGE };
    });
  }

  /** What a change's runner is told of its attachments: the images still in the store (a removed one is skipped), in the order attached. */
  context(o: AssetOwner, keys: string[]): ChangeContextAsset[] {
    const list = this.list(o);
    return keys.flatMap((key): ChangeContextAsset[] => {
      const a = list.find((x) => x.key === key);
      const abs = a && this.fileOf(o, a);
      if (!a || !abs || !existsSync(abs)) return [];
      return [{ key, url: mediaUrl(a.file), label: a.label || key, alt: a.alt, ...(a.width ? { width: a.width } : {}), ...(a.height ? { height: a.height } : {}), abs, bytes: statSync(abs).size }];
    });
  }

  /** Writes a change's `assets.json` into its job folder; its path, or null when no attached image is left to say. */
  writeContext(o: AssetOwner, keys: string[], jobDir: string): string | null {
    const list = this.context(o, keys);
    if (!list.length) return null;
    const file = path.join(jobDir, 'assets.json');
    atomic(file, JSON.stringify(list, null, 2));
    return file;
  }

  /* ---------- the app's copy ---------- */

  /**
   * Mirrors an app's uploads into its `web/public/media`, where the generated pages find them as `/media/<file>`. A file is copied when it
   * is not there (a key is never issued twice, so a file never changes); a file there that is no upload is removed, so an image that was
   * removed is no longer served. Nothing happens before the app exists. `public/` is outside what `app:gen` writes and `prune` touches.
   */
  syncAppMedia(slug: string) {
    const web = path.join(this.roots.gen, slug, 'web');
    if (!existsSync(web)) return;
    const o: AssetOwner = { slug, kind: 'APP' };
    const media = path.join(web, 'public', 'media');
    const files = new Set(this.list(o).map((a) => a.file));
    mkdirSync(media, { recursive: true });
    for (const name of readdirSync(media)) if (!files.has(name)) rmSync(path.join(media, name), { recursive: true, force: true });
    for (const a of this.list(o)) {
      const from = this.fileOf(o, a);
      const to = path.join(media, a.file);
      if (existsSync(from) && !existsSync(to)) copyFileSync(from, to);
    }
  }
}

/** A page's title as people read it: a template out ("Return {$page.r.number}" → "Return"), else its id in words. */
function pageTitle(title: unknown, id: string): string {
  const t = typeof title === 'string' ? title.replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').replace(/[\s·:—-]+$/, '').trim() : '';
  return t || id.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
}
