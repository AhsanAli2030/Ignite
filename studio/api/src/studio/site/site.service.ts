import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { Brief as BriefRow, Prisma, Project as ProjectRow } from '../../prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { parsePatches, refuseChange, writeBrief } from '../brief-write';
import { GEN_SITES } from '../paths';
import { ProjectsService } from '../projects.service';
import {
  applySitePatch, siteAssetSchema, siteBriefSchema, siteCoverage, siteLint, siteQuestionsLeft,
  type BriefPatch, type SiteAsset, type SiteBrief, type SiteLook, type SitePlan,
} from '../shared';
import { imageInfo } from './image-info';
import { readSiteFile, readSiteLook, readSitePlan, siteSpecDir } from './site-disk';

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const MAX_ASSETS = 60;
const KEY = /^[a-z][a-z0-9-]*$/;

type Upload = { originalname: string; size: number; buffer: Buffer };

/**
 * A website's data: its brief (a site Brief in Brief.data), its plan and look on disk (site-specs/<slug>), its
 * uploads (which belong to the project, not to a brief version, so attaching a photo never unapproves a brief) and
 * the messages its forms received. Everything an app keeps in specs/ and its manifest, a site keeps here.
 */
@Injectable()
export class SiteService {
  constructor(private readonly prisma: PrismaService, private readonly projects: ProjectsService) {}

  /* ---------- on disk ---------- */

  specDir(slug: string) {
    return siteSpecDir(slug);
  }

  private assetsDir(slug: string) {
    return path.join(this.specDir(slug), 'assets');
  }

  plan(slug: string): SitePlan | null {
    return readSitePlan(slug);
  }

  look(slug: string): SiteLook | null {
    return readSiteLook(slug);
  }

  hasPlan(slug: string) {
    return existsSync(path.join(this.specDir(slug), 'plan.json'));
  }

  assets(slug: string): SiteAsset[] {
    return (readSiteFile(slug, 'assets.json', z.array(siteAssetSchema)) as SiteAsset[] | null) ?? [];
  }

  private saveAssets(slug: string, list: SiteAsset[]) {
    mkdirSync(this.specDir(slug), { recursive: true });
    const file = path.join(this.specDir(slug), 'assets.json');
    writeFileSync(`${file}.tmp`, JSON.stringify(list, null, 2));
    renameSync(`${file}.tmp`, file);
  }

  /* ---------- the site as the UI reads it ---------- */

  private assetView(slug: string, a: SiteAsset) {
    return { ...a, url: `/studio/projects/${slug}/site/assets/${a.key}` };
  }

  view(p: ProjectRow) {
    const plan = this.plan(p.slug);
    return {
      plan,
      look: this.look(p.slug),
      pages: (plan?.pages ?? []).map((x) => ({ id: x.key, path: x.path, title: x.title })),
      assets: this.assets(p.slug).map((a) => this.assetView(p.slug, a)),
    };
  }

  /* ---------- the brief ---------- */

  /** A stored site Brief, with the project's current uploads in it. */
  briefData(row: BriefRow, slug: string): SiteBrief {
    return siteBriefSchema.parse({ ...(row.data as object), assets: this.assets(slug) });
  }

  briefVersionView(row: BriefRow, slug: string) {
    const data = this.briefData(row, slug);
    return { version: row.version, data, coverage: siteCoverage(data).total, approvedAt: iso(row.approvedAt), createdAt: row.createdAt.toISOString() };
  }

  /** The questions the website interview has left: measured against the answers given and the topics Studio has asked about. */
  private async questionsLeft(projectId: string, data: SiteBrief) {
    const { answered, asked } = await this.projects.interviewed(projectId);
    return siteQuestionsLeft(data, answered, asked);
  }

  async briefView(p: ProjectRow, version?: number) {
    const all = await this.prisma.brief.findMany({ where: { projectId: p.id }, orderBy: { version: 'asc' } });
    if (!all.length) throw new NotFoundException('This project has no brief');
    const cur = (version && all.find((v) => v.version === version)) || all[all.length - 1];
    const data = this.briefData(cur, p.slug);
    return {
      ...this.briefVersionView(cur, p.slug),
      detail: siteCoverage(data),
      lint: siteLint(data),
      /** As an app's: the questions the interview has left, null once the version is approved. */
      left: cur.approvedAt ? null : await this.questionsLeft(p.id, data),
      versions: all.map((v) => ({ version: v.version, coverage: v.coverage, approvedAt: iso(v.approvedAt), createdAt: v.createdAt.toISOString() })),
    };
  }

  /** Edits the working brief: the latest version, or a new one after approval. Uploads are never part of it. */
  async writeBrief(project: ProjectRow, change: { patches: BriefPatch[] } | { data: unknown }) {
    const { row, next } = await writeBrief(this.prisma, project.id, (cur) => {
      let next: SiteBrief;
      try {
        const stored = siteBriefSchema.parse(cur.data);
        next = 'patches' in change
          ? change.patches.filter((x) => x.path.split('.')[0] !== 'assets').reduce(applySitePatch, stored)
          : siteBriefSchema.parse(change.data);
      } catch (e) {
        refuseChange(e);
      }
      return { next, json: { ...next, assets: [] } as unknown as Prisma.InputJsonValue, coverage: siteCoverage(next).total };
    });
    await this.prisma.project.update({
      where: { id: project.id },
      data: { name: next.site.name?.trim() || project.name, oneLiner: next.site.oneLiner?.trim() || project.oneLiner },
    });
    return row;
  }

  async patchBrief(p: ProjectRow, body: { patches?: unknown; data?: unknown }) {
    if (body.patches !== undefined) {
      await this.writeBrief(p, { patches: parsePatches(body.patches) });
    } else if (body.data !== undefined) {
      await this.writeBrief(p, { data: body.data });
    } else {
      throw new BadRequestException('Send patches or data');
    }
    return this.briefView(p);
  }

  /* ---------- uploads ---------- */

  addAsset(p: ProjectRow, file: Upload | undefined, meta: { kind?: unknown; label?: unknown; alt?: unknown }) {
    if (!file?.buffer?.length) throw new BadRequestException('Choose an image to upload');
    if (file.size > MAX_UPLOAD_BYTES) throw new BadRequestException('That image is over 8 MB');
    const info = imageInfo(file.buffer);
    if (info.ok === false) throw new BadRequestException(info.why);
    const list = this.assets(p.slug);
    if (list.length >= MAX_ASSETS) throw new BadRequestException(`A site can hold ${MAX_ASSETS} images; remove one first`);
    const kind = meta.kind === 'logo' ? 'logo' : 'photo';
    // keys are never reused, so a plan or a site that once named one can't silently show another image
    const numbers = list.map((a) => Number(/^photo(\d+)$/.exec(a.key)?.[1] ?? 0));
    const key = kind === 'logo' && !list.some((a) => a.key === 'logo') ? 'logo' : `photo${Math.max(0, ...numbers) + 1}`;
    const name = String(file.originalname ?? '').replace(/\.[^.]*$/, '').replace(/[-_]+/g, ' ').replace(/[^\p{L}\p{N} .,'&()]/gu, '').trim().slice(0, 120);
    const asset: SiteAsset = {
      key, kind, file: `${key}.${info.ext}`,
      label: (typeof meta.label === 'string' && meta.label.trim() ? meta.label.trim().slice(0, 120) : name) || key,
      alt: typeof meta.alt === 'string' ? meta.alt.trim().slice(0, 300) : '',
      ...(info.width ? { width: info.width } : {}), ...(info.height ? { height: info.height } : {}),
    };
    const dir = this.assetsDir(p.slug);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, asset.file), file.buffer);
    this.saveAssets(p.slug, [...list, asset]);
    return this.assetView(p.slug, asset);
  }

  patchAsset(p: ProjectRow, key: string, body: { label?: unknown; alt?: unknown; kind?: unknown }) {
    const list = this.assets(p.slug);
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
    this.saveAssets(p.slug, list);
    return this.assetView(p.slug, next);
  }

  /** Removes an upload, unless the plan or the look still shows it. */
  removeAsset(p: ProjectRow, key: string) {
    const list = this.assets(p.slug);
    const a = list.find((x) => x.key === key);
    if (!a) throw new NotFoundException('No such image');
    const ref = `asset:${key}`;
    const usedOn = this.plan(p.slug)?.pages.find((pg) => pg.sections.some((s) => s.media.includes(ref)));
    if (usedOn) throw new BadRequestException(`That image is used on ${usedOn.title}. Ask for it to be replaced in the plan first.`);
    if (this.look(p.slug)?.logo.asset === key) throw new BadRequestException('That image is the site’s logo. Ask for another look or upload a new logo first.');
    rmSync(path.join(this.assetsDir(p.slug), path.basename(a.file)), { force: true });
    this.saveAssets(p.slug, list.filter((x) => x.key !== key));
    return { ok: true as const };
  }

  /** An upload's file and content type, for Studio's own pages. */
  assetFile(p: ProjectRow, key: string) {
    if (!KEY.test(key)) throw new NotFoundException('No such image');
    const a = this.assets(p.slug).find((x) => x.key === key);
    const abs = a && path.join(this.assetsDir(p.slug), path.basename(a.file));
    if (!a || !abs || !existsSync(abs)) throw new NotFoundException('No such image');
    const ext = path.extname(a.file).slice(1).toLowerCase();
    const type = ({ png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml' } as Record<string, string>)[ext] ?? 'application/octet-stream';
    return { abs, type };
  }

  /* ---------- the Inbox ---------- */

  outbox(p: ProjectRow) {
    const dir = path.join(GEN_SITES, p.slug, '.outbox');
    if (!existsSync(dir)) return [];
    const out: { at: string }[] = [];
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.json')).sort().slice(-200)) {
      try {
        const m = JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
        if (m && typeof m.at === 'string' && typeof m.form === 'string' && Array.isArray(m.fields)) out.push(m);
      } catch {
        /* a message being written, or a broken file */
      }
    }
    return out.sort((a, b) => b.at.localeCompare(a.at));
  }
}
