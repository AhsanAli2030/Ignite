import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Brief as BriefRow, Prisma, Project as ProjectRow } from '../../prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { z } from 'zod';
import { AssetsService, type AssetOwner } from '../assets.service';
import { parsePatches, refuseChange, writeBrief, writeBriefRow } from '../brief-write';
import { GEN_SITES, jobDir } from '../paths';
import { ProjectsService } from '../projects.service';
import {
  MODEL_KEY, VIDEO_KEY, addedUtterances, applySitePatch, hearKit, kitFit, kitWhy, normaliseExperience, sameStyles, settleKit, siteBriefSchema, siteCoverage, siteLint,
  siteLookKey, sitePreparedSchema, siteQuestionsLeft, siteReferenceSchema,
  type AssetView, type BriefPatch, type ExploreResult, type SiteAsset, type SiteBrief, type SiteLook, type SitePlan, type SitePrepared, type SiteReference, type Style,
} from '../shared';
import { readSiteFile, readSiteLook, readSitePlan, siteSpecDir } from './site-disk';

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const owner = (slug: string): AssetOwner => ({ slug, kind: 'SITE' });

/**
 * A website approved with its Brief is planned and built in one run: the Plan writes every page at once and the Build
 * follows it page by page (websites one-run design). A site read from an address keeps its two steps for now.
 * STUDIO_SITE_THROUGH=off brings back "Approve plan" for every website.
 */
export const siteOneRun = (b: SiteBrief) => !b.source && (process.env.STUDIO_SITE_THROUGH ?? 'on').toLowerCase() !== 'off';

export const MAX_MODEL_BYTES = 40 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024;

type Upload = { originalname: string; size: number; buffer: Buffer };

/**
 * A website's data: its brief (a site Brief in Brief.data), its plan and look on disk (site-specs/<slug>), its
 * uploads (the project's images, kept by AssetsService: they belong to the project, not to a brief version, so
 * attaching a photo never unapproves a brief) and the messages its forms received. Everything an app keeps in specs/
 * and its manifest, a site keeps here.
 */
/** Stock clips can be found (a Pixabay or Pexels key; the builder reads the same env, video-source.ts). */
const stockClips = () => !!(process.env.PIXABAY_API_KEY || process.env.PEXELS_API_KEY);

/**
 * Studio's own choice of parts, without film unless the person asked for it (in words, or by uploading a clip: `settleKit` adds what they asked).
 * Finding, cutting and encoding clips was the slowest part of a website's build, minutes after its pages were written (2026-12-02: a site
 * nobody asked video of finished 6 minutes after its last page, on its clips), and with no stock key film became a colour grade on photographs
 * (2026-11-28). A site that would be left with nothing gets depth instead. STUDIO_SITE_FILM=auto gives Studio its own choice of film back.
 */
export function withoutUnfilmable(choice: readonly Style[], heard: { asked?: readonly Style[]; plain?: boolean }): Style[] {
  const own = process.env.STUDIO_SITE_FILM === 'auto' && stockClips();
  if (own || !choice.includes('cinematic') || heard.asked?.includes('cinematic')) return [...choice];
  const rest = choice.filter((s) => s !== 'cinematic');
  return rest.length || heard.plain ? rest : ['depth'];
}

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

  /** Where the design came from, for the Plan page: read from the direction the Plan drew. Null for a site made from an existing one. */
  design(slug: string): { source: 'library' | 'original'; name?: string; score?: number; why?: string; closest?: number } | null {
    try {
      const d = JSON.parse(readFileSync(path.join(this.specDir(slug), 'direction.json'), 'utf8')) as { from?: string; library?: { name?: unknown; score?: unknown; why?: unknown }; invented?: unknown; family?: unknown; missed?: unknown };
      if (d.from === 'site' || d.from === 'site-redrawn') return null;
      if (d.library) return { source: 'library', name: String(d.library.name ?? ''), score: Number(d.library.score ?? 0), why: String(d.library.why ?? '') };
      if (d.invented || d.family) return { source: 'original', ...(typeof d.missed === 'number' && d.missed >= 0 ? { closest: d.missed } : {}) };
    } catch { /* no direction yet */ }
    return null;
  }

  hasPlan(slug: string) {
    return existsSync(path.join(this.specDir(slug), 'plan.json'));
  }

  assets(slug: string): SiteAsset[] {
    return this.store.list(owner(slug));
  }

  /* ---------- the site as the UI reads it ---------- */

  async view(p: ProjectRow) {
    const plan = this.plan(p.slug);
    // exploring again starts from nothing on screen; what the last run brought in stays on disk until this one saves
    const exploring = await this.prisma.buildJob.count({ where: { projectId: p.id, kind: 'EXPLORE', status: { in: ['QUEUED', 'RUNNING'] } } });
    const hidden = new Set(exploring ? this.ingested(p.slug) : []);
    const reference = exploring ? null : this.reference(p.slug);
    return {
      plan,
      look: this.look(p.slug),
      design: plan ? this.design(p.slug) : null,
      pages: (plan?.pages ?? []).map((x) => ({ id: x.key, path: x.path, title: x.title })),
      assets: this.store.views(owner(p.slug)).filter((a) => !hidden.has(a.key)),
      reference: reference ? { pages: reference.pages.map((x) => ({ path: x.path, title: x.title, shot: x.shot })), colours: reference.colours, fonts: reference.fonts } : null,
    };
  }

  /* ---------- what an Explore job brought in ---------- */

  reference(slug: string): SiteReference | null {
    return readSiteFile(slug, path.join('reference', 'reference.json'), siteReferenceSchema) as SiteReference | null;
  }

  /** The keys of the images the last Explore brought in: exploring again removes these and never the person's own. */
  private ingested(slug: string): string[] {
    return readSiteFile(slug, 'ingested.json', z.array(z.string())) ?? [];
  }

  private saveIngested(slug: string, keys: string[]) {
    mkdirSync(this.specDir(slug), { recursive: true });
    writeFileSync(path.join(this.specDir(slug), 'ingested.json'), JSON.stringify(keys));
  }

  /**
   * The end of a passed Explore: pictures, then the reference, then the brief last, so nothing before this point has
   * touched the project and a run that stopped leaves it as it was. The brief becomes a new version if the last run
   * wrote one. `input`: what this run was asked to read. The depth and the person's permission stay the stored ones.
   */
  async saveExplored(p: ProjectRow, dir: string, r: Extract<ExploreResult, { ok: true }>, input: { url: string; request: string; permission?: { by: string; at: string } }) {
    const cur = await this.projects.latestBrief(p.id);
    if (!cur) throw new NotFoundException('This project has no brief');
    if (!siteBriefSchema.parse(cur.data).source) throw new BadRequestException('This site was started with the interview');
    const draft = siteBriefSchema.parse(r.brief);

    this.store.drop(owner(p.slug), this.ingested(p.slug));
    this.saveIngested(p.slug, []);

    const keys = new Map<string, string>();
    const skipped = [...r.skipped];
    for (const img of r.images) {
      if (!/^img-[0-9a-f]{12}\.(png|jpg|webp)$/.test(img.file)) continue;
      // the person's own logo beats the site's
      if (img.kind === 'logo' && this.assets(p.slug).some((a) => a.kind === 'logo')) continue;
      try {
        const buffer = readFileSync(path.join(dir, 'images', img.file));
        keys.set(img.id, this.store.add(owner(p.slug), { originalname: img.file, size: buffer.length, buffer }, { kind: img.kind, label: img.label, alt: img.alt }).key);
      } catch (e) {
        skipped.push(`A picture (${img.label}) was left out: ${(e as Error).message}`);
      }
    }
    this.saveIngested(p.slug, [...keys.values()]);

    const refDir = path.join(this.specDir(p.slug), 'reference');
    rmSync(refDir, { recursive: true, force: true });
    mkdirSync(path.join(refDir, 'slices'), { recursive: true });
    for (const page of r.reference.pages) for (const f of page.slices) if (/^p\d+-[a-z0-9]+\.jpg$/.test(f) && existsSync(path.join(dir, 'slices', f))) copyFileSync(path.join(dir, 'slices', f), path.join(refDir, 'slices', f));
    const reference: SiteReference = {
      ...r.reference,
      // a picture that didn't come across has no place in the words
      pages: r.reference.pages.map((x) => ({ ...x, text: x.text.replace(/\[picture (img-[0-9a-f]{12})\]\n?/g, (_, id: string) => (keys.has(id) ? `[picture asset:${keys.get(id)}]\n` : '')) })),
    };
    writeFileSync(path.join(refDir, 'reference.json'), JSON.stringify(reference, null, 1));

    // the brief through the guarded writer, built on the latest as it is when it lands
    const { next } = await writeBrief(this.prisma, p.id, (row) => {
      const stored = siteBriefSchema.parse(row.data);
      if (!stored.source) throw new BadRequestException('This site was started with the interview');
      // the kit comes from the person's own words only (their request, then the Brief), never from the reader: a request
      // is heard when it is new, so exploring again with the same words keeps what the Brief page said since
      const fresh = input.request.trim() && (!stored.source.exploredAt || input.request.trim() !== stored.source.request.trim());
      const heard = fresh ? hearKit(stored.kit, [{ text: input.request }]) : stored.kit;
      const parts = settleKit(stored.kit.decided ? stored.experience : [], heard);
      const data: SiteBrief = {
        ...draft,
        site: { ...draft.site, slug: p.slug, name: draft.site.name.slice(0, 120) || p.name },
        context: { ...draft.context, depth: stored.context.depth, depthLocked: stored.context.depthLocked },
        experience: parts,
        kit: { ...heard, decided: true, why: stored.kit.why && sameStyles(parts, stored.experience) ? stored.kit.why : kitWhy(parts, heard) },
        source: { ...stored.source, url: input.url, request: input.request, ...(input.permission ? { permission: input.permission } : {}), design: r.design, changes: r.changes, skipped, exploredAt: new Date().toISOString() },
        assets: [],
      };
      // explored before: the brief it had stays as its own version
      return { next: data, json: data as unknown as Prisma.InputJsonValue, coverage: siteCoverage(data).total, fresh: !!stored.source.exploredAt };
    });
    await this.projects.copyNames(p, { name: next.site.name, oneLiner: next.site.oneLiner.trim() || p.oneLiner });
  }

  /** Drops the URL, before anything has come across: the project goes on as one started with the interview. */
  async dropSource(p: ProjectRow) {
    await writeBrief(this.prisma, p.id, (cur) => {
      const stored = siteBriefSchema.parse(cur.data);
      if (!stored.source) throw new BadRequestException('This site was started with the interview');
      if (stored.source.exploredAt) throw new BadRequestException('This site has been explored: change its brief instead');
      const { source: _gone, ...rest } = stored;
      void _gone;
      return { next: rest, json: { ...rest, assets: [] } as unknown as Prisma.InputJsonValue, coverage: siteCoverage(rest).total };
    });
  }

  /* ---------- the brief ---------- */

  /**
   * The design made in the background (a website LOOK job), into every Brief version from `fromVersion` whose design it
   * still fits (approved ones too, as an app's look). One field set, through the guarded row writer, so an interview's
   * patch or a person's edit written meanwhile is built on and never overwritten. Returns how many versions took it.
   */
  async mergePrepared(projectId: string, slug: string, fromVersion: number, prepared: SitePrepared): Promise<number> {
    const value = sitePreparedSchema.parse(prepared);
    const rows = await this.prisma.brief.findMany({ where: { projectId, version: { gte: fromVersion } }, select: { id: true } });
    let n = 0;
    for (const { id } of rows) {
      const took = await writeBriefRow(this.prisma, id, (cur) => {
        if (siteLookKey(this.briefData(cur, slug)) !== value.key) return null;
        return { json: { ...(cur.data as object), prepared: value } as unknown as Prisma.InputJsonValue, coverage: cur.coverage };
      });
      if (took) n++;
    }
    return n;
  }

  /** The project's owner's email: where a website's forms send when the person gave no address. */
  async ownerEmail(project: Pick<ProjectRow, 'ownerId'>): Promise<string> {
    return (await this.prisma.user.findUnique({ where: { id: project.ownerId }, select: { email: true } }))?.email ?? '';
  }

  /** A stored site Brief, with the project's current uploads in it. */
  briefData(row: BriefRow, slug: string): SiteBrief {
    return siteBriefSchema.parse({ ...(row.data as object), assets: this.assets(slug) });
  }

  /**
   * The design key a background design job (LOOK) is making its design for: the Brief it was started with (its
   * brief.json, uploads included), or before it starts, its Brief version's with the uploads as they are now.
   */
  async lookKeyOf(job: { id: string; projectId: string; briefVersion: number | null }, slug: string): Promise<string | null> {
    const file = path.join(jobDir(job.id), 'brief.json');
    if (existsSync(file)) {
      try { return siteLookKey(JSON.parse(readFileSync(file, 'utf8')) as SiteBrief); } catch { /* read below */ }
    }
    if (job.briefVersion === null) return null;
    const row = await this.prisma.brief.findUnique({ where: { projectId_version: { projectId: job.projectId, version: job.briefVersion } } });
    return row ? siteLookKey(this.briefData(row, slug)) : null;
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

  /**
   * Edits the working brief: the latest version, or a new one after approval, through the guarded writer. Uploads are never part of it,
   * nor where the site came from (the Explore job's) or the design made in the background (a LOOK job's), and nor is the kit's record
   * on a whole-brief save (the server keeps it). `by: 'person'`: the person's own edit, whose new words are heard for the kit
   * (studio-shared kit-choice.ts), so "a short film of the vines" in Motion adds film.
   */
  async writeBrief(project: ProjectRow, change: { patches: BriefPatch[] } | { data: unknown }, by: 'studio' | 'person' = 'studio') {
    const { row, next } = await writeBrief(this.prisma, project.id, (cur) => {
      let next: SiteBrief;
      try {
        const stored = siteBriefSchema.parse(cur.data);
        const top = (x: BriefPatch) => x.path.split('.')[0];
        next = 'patches' in change
          ? change.patches.filter((x) => !['assets', 'source', 'prepared'].includes(top(x)) && !(by === 'person' && top(x) === 'kit')).reduce(applySitePatch, stored)
          // a form opened before Studio chose the kit would otherwise put the old parts back; the design made in the
          // background is Studio's to write (a LOOK job), never a save's
          : { ...siteBriefSchema.parse(change.data), experience: stored.experience, kit: stored.kit, prepared: stored.prepared };
        if (!stored.prepared) delete next.prepared;
        // where a site came from is the Explore job's to write
        if (stored.source) next = { ...next, source: stored.source };
        else delete next.source;
        if (by === 'person') next = this.heardFromPerson(stored, next);
      } catch (e) {
        refuseChange(e);
      }
      return { next, json: { ...next, assets: [] } as unknown as Prisma.InputJsonValue, coverage: siteCoverage(next).total };
    });
    await this.projects.copyNames(project, { name: next.site.name?.trim() || project.name, oneLiner: next.site.oneLiner?.trim() || project.oneLiner });   // a copy that fails does not fail the write
    return row;
  }

  /**
   * The person's own edit, heard for the kit: the clauses they added (a "no video" in what to avoid rules film out), and
   * a change they made to the parts themselves (an API driver's patch). Their word wins; the reason is rewritten when
   * the parts move.
   */
  private heardFromPerson(stored: SiteBrief, next: SiteBrief): SiteBrief {
    let heard = hearKit(next.kit, addedUtterances(stored, next));
    const added = next.experience.filter((x) => !stored.experience.includes(x));
    const removed = stored.experience.filter((x) => !next.experience.includes(x));
    if (added.length || removed.length) {
      heard = {
        ...heard,
        asked: normaliseExperience([...heard.asked.filter((x) => !removed.includes(x)), ...added]),
        refused: normaliseExperience([...heard.refused.filter((x) => !added.includes(x)), ...removed]),
      };
    }
    const parts = settleKit(next.experience, heard);
    const why = sameStyles(parts, stored.experience) ? next.kit.why : kitWhy(parts, heard);
    return { ...next, experience: parts, kit: { ...heard, why } };
  }

  /**
   * A website's kit (film, depth, live 3D), settled from what the person said (studio-shared kit-choice.ts): their interview messages not
   * heard yet, each once and in order; Studio's choice (the parts the interviewer set, else the usual parts for this kind of organisation);
   * and the rule that the person's words win. Code, no model. Run before a design is made for the Brief and at Approve, so the turn's own
   * stream stays as it is; written only when it moved.
   */
  /**
   * `final`: the interview is over (the brief is open, or being approved). Before that the kit's default for this kind of site (`kitFit`) is not
   * written: the interviewer's last read decides the parts, and a default written early only made the design made meanwhile stale (its key changed
   * when the interviewer took the part away), so Approve made it again (2026-11-27: 4 of the 5 latest sites).
   */
  async settleKit(p: ProjectRow, o: { final?: boolean } = {}) {
    const cur = await this.projects.latestBrief(p.id);
    if (!cur || cur.approvedAt) return;
    const brief = this.briefData(cur, p.slug);
    const final = o.final ?? true;
    const rows = await this.prisma.message.findMany({ where: { projectId: p.id, role: 'PERSON' }, orderBy: { createdAt: 'asc' }, select: { id: true, text: true } });
    const done = new Set(brief.kit.heard);
    const fresh = rows.filter((m) => !done.has(m.id));
    const heard = hearKit(brief.kit, fresh.map((m) => ({ text: m.text })));
    const fit = kitFit(brief, rows[0]?.text ?? '');
    const fromFit = final && !brief.kit.decided && !brief.experience.length;
    const chosen = fromFit ? normaliseExperience([...fit.parts, ...brief.experience]) : brief.experience;
    const parts = settleKit(withoutUnfilmable(chosen, heard), heard);
    // the interviewer's reason stands when its choice did; the usual parts have their own; anything else, code says why
    const why = !fromFit && brief.kit.why.trim() && sameStyles(parts, brief.experience) ? brief.kit.why.trim()
      : fromFit && sameStyles(parts, fit.parts) && !heard.said.length ? `${fit.why.charAt(0).toUpperCase()}${fit.why.slice(1)}.`
      : kitWhy(parts, heard);
    const kit = { ...heard, why, decided: true, heard: [...brief.kit.heard, ...fresh.map((m) => m.id)] };
    const moved = !sameStyles(parts, brief.experience);
    if (!moved && JSON.stringify(kit) === JSON.stringify(brief.kit)) return;
    await this.writeBrief(p, { patches: [...(moved ? [{ path: 'experience', value: parts }] : []), { path: 'kit', value: kit }] });
  }

  /**
   * An upload of the person's own footage (film) or 3D model (live 3D) asks for that part, like saying so. The part
   * that was added, or null. Once the brief is approved, a part it already has needs no new version.
   */
  async uploadAsks(p: ProjectRow, part: Style, label: string): Promise<Style | null> {
    const cur = await this.projects.latestBrief(p.id);
    if (!cur) return null;
    const stored = siteBriefSchema.parse(cur.data);
    if (stored.experience.includes(part) && (cur.approvedAt || stored.kit.asked.includes(part))) return null;
    const said = { text: `${part === 'cinematic' ? 'Your clip' : 'Your 3D model'}: ${label}`.slice(0, 140), ask: [part], refuse: [] as Style[], plain: false };
    const heard = {
      ...stored.kit,
      asked: normaliseExperience([...stored.kit.asked, part]),
      refused: stored.kit.refused.filter((x) => x !== part),
      said: [...stored.kit.said.filter((x) => x.text !== said.text), said].slice(-8),
    };
    const parts = settleKit(stored.experience, heard);
    const added = !stored.experience.includes(part) && parts.includes(part);
    await this.writeBrief(p, { patches: [{ path: 'experience', value: parts }, { path: 'kit', value: { ...heard, why: added ? kitWhy(parts, heard) : stored.kit.why } }] });
    return added ? part : null;
  }

  async patchBrief(p: ProjectRow, body: { patches?: unknown; data?: unknown }) {
    if (body.patches !== undefined) {
      await this.writeBrief(p, { patches: parsePatches(body.patches) }, 'person');
    } else if (body.data !== undefined) {
      // a form opened before a run finished would otherwise put the old words over what it wrote
      const cur = await this.projects.latestBrief(p.id);
      const stored = cur ? siteBriefSchema.safeParse(cur.data) : null;
      const sent = (body.data as { source?: { exploredAt?: unknown } } | null)?.source;
      if (stored?.success && stored.data.source && sent && sent.exploredAt !== stored.data.source.exploredAt) throw new BadRequestException('The brief has changed since you opened it. Reload to see the latest.');
      await this.writeBrief(p, { data: body.data }, 'person');
    } else {
      throw new BadRequestException('Send patches or data');
    }
    return this.briefView(p);
  }

  /* ---------- uploads (the images themselves are AssetsService's) ---------- */

  /** An image of the person's: their own logo goes ahead of one an Explore brought in (the first logo is the one used). */
  addAsset(slug: string, file: Upload | undefined, meta: { kind?: unknown; label?: unknown; alt?: unknown }): AssetView {
    const ingested = new Set(this.ingested(slug));
    const first = meta.kind === 'logo' && this.assets(slug).some((a) => a.kind === 'logo' && ingested.has(a.key));
    return this.store.add(owner(slug), file, meta, { first });
  }

  /** A cinematic site's chosen clip, by its first frame: what the Plan page shows for `video:<key>`. */
  videoPoster(p: ProjectRow, key: string) {
    if (!VIDEO_KEY.test(key)) throw new NotFoundException('No such clip');
    const abs = path.join(this.specDir(p.slug), 'videos', key, 'poster.jpg');
    if (!existsSync(abs)) throw new NotFoundException('No such clip');
    return abs;
  }

  /* ---------- the person's own 3D models (live 3D: an upload asks for it, see uploadAsks) ---------- */

  private ownModelsFile(slug: string) {
    return path.join(this.specDir(slug), 'own-models.json');
  }

  ownModels(p: ProjectRow): { key: string; label: string; file: string; bytes: number }[] {
    try {
      const list = JSON.parse(readFileSync(this.ownModelsFile(p.slug), 'utf8'));
      return Array.isArray(list) ? list.filter((m) => m && /^own[0-9]+$/.test(m.key) && typeof m.file === 'string') : [];
    } catch {
      return [];
    }
  }

  /**
   * One of the person's own 3D models, as a .glb (binary glTF 2.0): the Plan finds it first, and Studio compresses and
   * renders it like any other. Checked to be a GLB by its header; up to 40 MB, eight a site.
   */
  addOwnModel(p: ProjectRow, file: Upload | undefined, meta: { label?: unknown }) {
    if (!file?.buffer?.length) throw new BadRequestException('Choose a .glb file to upload');
    if (file.size > MAX_MODEL_BYTES) throw new BadRequestException('That model is over 40 MB: export it with smaller textures');
    const b = file.buffer;
    if (b.length < 20 || b.subarray(0, 4).toString('latin1') !== 'glTF' || b.readUInt32LE(4) !== 2) throw new BadRequestException('That isn’t a .glb (binary glTF 2.0) file. Export the model as .glb and try again');
    const list = this.ownModels(p);
    if (list.length >= 8) throw new BadRequestException('A site can hold eight of your models; remove one first');
    const n = Math.max(0, ...list.map((m) => Number(m.key.slice(3)))) + 1;
    const key = `own${n}`;
    const label = (typeof meta.label === 'string' && meta.label.trim() ? meta.label : String(file.originalname ?? '').replace(/\.[^.]*$/, '')).replace(/[-_]+/g, ' ').replace(/[^\p{L}\p{N} .,'&()]/gu, '').trim().slice(0, 80) || key;
    const dir = path.join(this.specDir(p.slug), 'own-models');
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, `${key}.glb`), b);
    const next = [...list, { key, label, file: `${key}.glb`, bytes: b.length }];
    writeFileSync(`${this.ownModelsFile(p.slug)}.tmp`, JSON.stringify(next, null, 2));
    renameSync(`${this.ownModelsFile(p.slug)}.tmp`, this.ownModelsFile(p.slug));
    return { key, label, bytes: b.length };
  }

  removeOwnModel(p: ProjectRow, key: string) {
    const list = this.ownModels(p);
    const m = list.find((x) => x.key === key);
    if (!m) throw new NotFoundException('No such model');
    rmSync(path.join(this.specDir(p.slug), 'own-models', path.basename(m.file)), { force: true });
    writeFileSync(this.ownModelsFile(p.slug), JSON.stringify(list.filter((x) => x.key !== key), null, 2));
    return { ok: true };
  }

  /* ---------- the person's own footage (film: an upload asks for it, see uploadAsks) ---------- */

  private ownVideosFile(slug: string) {
    return path.join(this.specDir(slug), 'own-videos.json');
  }

  ownVideos(p: ProjectRow): { key: string; label: string; file: string; bytes: number }[] {
    try {
      const list = JSON.parse(readFileSync(this.ownVideosFile(p.slug), 'utf8'));
      return Array.isArray(list) ? list.filter((m) => m && /^own[0-9]+$/.test(m.key) && typeof m.file === 'string') : [];
    } catch {
      return [];
    }
  }

  /**
   * One of the person's own clips (.mp4 or .mov, checked by its header): the Plan offers it first, and Studio cuts,
   * grades and encodes it like any other. Up to 200 MB, four a site. Its sound is never used.
   */
  addOwnVideo(p: ProjectRow, file: Upload | undefined, meta: { label?: unknown }) {
    if (!file?.buffer?.length) throw new BadRequestException('Choose a video file to upload');
    if (file.size > MAX_VIDEO_BYTES) throw new BadRequestException('That clip is over 200 MB: trim it, or export it smaller');
    const b = file.buffer;
    // MP4 and QuickTime files both start with a box whose type is "ftyp" (or, in older QuickTime, "moov"/"mdat"/"wide")
    const box = b.length > 12 ? b.subarray(4, 8).toString('latin1') : '';
    if (!['ftyp', 'moov', 'mdat', 'wide', 'free'].includes(box)) throw new BadRequestException('That isn’t an .mp4 or .mov video. Export it as MP4 and try again');
    const list = this.ownVideos(p);
    if (list.length >= 4) throw new BadRequestException('A site can hold four of your clips; remove one first');
    const n = Math.max(0, ...list.map((m) => Number(m.key.slice(3)))) + 1;
    const key = `own${n}`;
    const ext = /\.mov$/i.test(String(file.originalname ?? '')) ? 'mov' : 'mp4';
    const label = (typeof meta.label === 'string' && meta.label.trim() ? meta.label : String(file.originalname ?? '').replace(/\.[^.]*$/, '')).replace(/[-_]+/g, ' ').replace(/[^\p{L}\p{N} .,'&()]/gu, '').trim().slice(0, 80) || key;
    const dir = path.join(this.specDir(p.slug), 'own-videos');
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, `${key}.${ext}`), b);
    const next = [...list, { key, label, file: `${key}.${ext}`, bytes: b.length }];
    writeFileSync(`${this.ownVideosFile(p.slug)}.tmp`, JSON.stringify(next, null, 2));
    renameSync(`${this.ownVideosFile(p.slug)}.tmp`, this.ownVideosFile(p.slug));
    return { key, label, bytes: b.length };
  }

  removeOwnVideo(p: ProjectRow, key: string) {
    const list = this.ownVideos(p);
    const m = list.find((x) => x.key === key);
    if (!m) throw new NotFoundException('No such clip');
    rmSync(path.join(this.specDir(p.slug), 'own-videos', path.basename(m.file)), { force: true });
    writeFileSync(this.ownVideosFile(p.slug), JSON.stringify(list.filter((x) => x.key !== key), null, 2));
    return { ok: true };
  }

  /** One of Studio's renders of a chosen model (front, side, back, top, three-quarter). */
  modelView(p: ProjectRow, key: string, view: string) {
    if (!MODEL_KEY.test(key) || !/^(front|side|back|top|three-quarter)$/.test(view)) throw new NotFoundException('No such view');
    const abs = path.join(this.specDir(p.slug), 'models', key, 'views', `${view}.webp`);
    if (!existsSync(abs)) throw new NotFoundException('No such view');
    return abs;
  }

  /** A WebGL site's chosen 3D model, by its render: what the Plan page shows for `model:<key>`. */
  modelPoster(p: ProjectRow, key: string) {
    if (!MODEL_KEY.test(key)) throw new NotFoundException('No such model');
    const abs = path.join(this.specDir(p.slug), 'models', key, 'poster.png');
    if (!existsSync(abs)) throw new NotFoundException('No such model');
    return abs;
  }

  /** A 3D parallax site's prepared photo (`scene:<key>`): the photo, or its subject cut out. */
  picture(p: ProjectRow, key: string, which: string) {
    if (!MODEL_KEY.test(key) || !/^(photo|subject)$/.test(which)) throw new NotFoundException('No such picture');
    const abs = path.join(this.specDir(p.slug), 'pictures', key, `${which}.webp`);
    if (!existsSync(abs)) throw new NotFoundException('No such picture');
    return abs;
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
