import { statSync } from 'node:fs';
import path from 'node:path';
import type { Brief as BriefRow } from '../prisma/client';
import { SITE_SPECS, SPECS } from './paths';
import { briefSchema, siteBriefSchema, tileNeed, tilePicture, type TileInput, type TileModel, type TilePicture } from './shared';
import { readSiteLook, readSitePlan } from './site/site-disk';
import { readSpecModel } from './spec-disk';

/** The files a picture is drawn from, per kind (relative to the project's folder). A change to any of them redraws the picture. */
const APP_FILES = (slug: string) => [`${slug}.manifest.json`, 'screens.json', 'look.json', 'seed/catalog.json', 'seed/users.json'];
const SITE_FILES = ['plan.json', 'look.json'];

/** When each file was last written, or `missing`: stat calls only. */
function stamp(dir: string, files: string[]) {
  return files.map((f) => { try { return statSync(path.join(dir, f)).mtimeMs; } catch { return 'missing'; } }).join(',');
}

/**
 * The picture of every project's tile on Home, kept one per project and drawn again only when what it is drawn from changed: the
 * brief row (`id` is its version, `rev` counts its writes), the kind of picture the status needs, and the plan files' mtimes.
 * A hit is a few stat calls; a miss reads the files and derives the map (studio-shared `tilePicture`).
 */
export class PictureCache {
  private readonly entries = new Map<string, { key: string; pic: TilePicture | null }>();

  constructor(
    private readonly roots = { specs: SPECS, sites: SITE_SPECS },
    private readonly onError: (slug: string, e: unknown) => void = () => undefined,
  ) {}

  /** The picture, or null when there is no brief or it will not draw (the tile then draws the sketch, and `onError` says why once). */
  of(p: { slug: string; kind: 'APP' | 'SITE' }, brief: Pick<BriefRow, 'id' | 'rev' | 'data'> | null, status: string, built: boolean): TilePicture | null {
    if (!brief) return null;
    const need = tileNeed(status, built);
    const dir = path.join(p.kind === 'SITE' ? this.roots.sites : this.roots.specs, p.slug);
    const key = `${brief.id}.${brief.rev}|${need}|${need === 'sketch' ? '' : stamp(dir, p.kind === 'SITE' ? SITE_FILES : APP_FILES(p.slug))}`;
    const had = this.entries.get(p.slug);
    if (had?.key === key) return had.pic;
    let pic: TilePicture | null = null;
    try {
      pic = tilePicture(this.inputOf(p, brief, need), need);
    } catch (e) {
      this.onError(p.slug, e);
    }
    this.entries.set(p.slug, { key, pic });
    return pic;
  }

  private inputOf(p: { slug: string; kind: 'APP' | 'SITE' }, brief: Pick<BriefRow, 'data'>, need: ReturnType<typeof tileNeed>): TileInput {
    if (p.kind === 'SITE') {
      const data = siteBriefSchema.parse(brief.data);
      return { kind: 'SITE', brief: data, site: need === 'sketch' ? null : { plan: readSitePlan(p.slug, this.roots.sites), look: readSiteLook(p.slug, this.roots.sites) } };
    }
    return { kind: 'APP', brief: briefSchema.parse(brief.data), model: need === 'sketch' ? null : (readSpecModel(p.slug, this.roots.specs) as TileModel | null) };
  }
}
