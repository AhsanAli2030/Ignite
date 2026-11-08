import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { Brief as BriefRow, Prisma, Project as ProjectRow } from '../../prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AssetsService, type AssetOwner } from '../assets.service';
import { parsePatches, refuseChange, writeBrief } from '../brief-write';
import { GEN_SITES } from '../paths';
import { ProjectsService } from '../projects.service';
import {
  applySitePatch, siteBriefSchema, siteCoverage, siteLint, siteQuestionsLeft,
  type BriefPatch, type SiteAsset, type SiteBrief, type SiteLook, type SitePlan,
} from '../shared';
import { readSiteLook, readSitePlan, siteSpecDir } from './site-disk';

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const owner = (slug: string): AssetOwner => ({ slug, kind: 'SITE' });

/**
 * A website's data: its brief (a site Brief in Brief.data), its plan and look on disk (site-specs/<slug>), its
 * uploads (the project's images, kept by AssetsService: they belong to the project, not to a brief version, so
 * attaching a photo never unapproves a brief) and the messages its forms received. Everything an app keeps in specs/
 * and its manifest, a site keeps here.
 */
@Injectable()
export class SiteService {
  constructor(private readonly prisma: PrismaService, private readonly projects: ProjectsService, private readonly store: AssetsService) {}

  /* ---------- on disk ---------- */

  specDir(slug: string) {
    return siteSpecDir(slug);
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
    return this.store.list(owner(slug));
  }

  /* ---------- the site as the UI reads it ---------- */

  view(p: ProjectRow) {
    const plan = this.plan(p.slug);
    return {
      plan,
      look: this.look(p.slug),
      pages: (plan?.pages ?? []).map((x) => ({ id: x.key, path: x.path, title: x.title })),
      assets: this.store.views(owner(p.slug)),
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
