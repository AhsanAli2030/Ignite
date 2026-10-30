import { BadRequestException, Injectable, Logger, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { Prisma, type BuildJob, type Brief as BriefRow, type Message as MessageRow, type Project as ProjectRow } from '../prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { GEN, SPECS } from './paths';
import { PreviewService } from './preview.service';
import { applyPatch, briefSchema, coverage, emptyBrief, lint, type Brief, type BriefPatch } from './shared';

/** Deep, quiet tones for a project's mark; picked from the slug so a project keeps its colour. */
const ACCENTS = ['#4F46E5', '#1F7A6D', '#B4532A', '#2E5E4E', '#C2410C', '#7A2E2E', '#2D4A6B', '#6B4E9B', '#8A5A12', '#3F6212'];
const accentFor = (slug: string) => ACCENTS[[...slug].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % ACCENTS.length];

const STOP = new Set(['to', 'for', 'of', 'and', 'with', 'that', 'which', 'the', 'a', 'an', 'in', 'on', 'by', 'from', 'where', 'who', 'so']);

/** "A healthcare application to monitor patients" → "Healthcare Application". */
export function nameFromLine(line: string): string {
  const words = line.split(/[.,;:!?—–(\n]/)[0].trim().split(/\s+/).filter(Boolean);
  while (words.length && STOP.has(words[0].toLowerCase())) words.shift();
  const out: string[] = [];
  for (const w of words) {
    if (out.length && STOP.has(w.toLowerCase())) break;
    out.push(w.replace(/[^\p{L}\p{N}'&-]/gu, ''));
    if (out.length === 3) break;
  }
  const name = out.filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  return name || 'Untitled';
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export type ProjectView = {
  id: string; slug: string; name: string; oneLiner: string | null; status: string; coverage: number; briefVersion: number;
  lastBuild: { number: number; status: string; endedAt: string | null } | null;
  preview: { webUrl: string; awake: boolean; logins: { label: string; email: string; password: string }[] } | null;
  accent: string; createdAt: string; updatedAt: string;
};

export const FIRST_QUESTION = {
  text: 'Who will use it? Name each kind of person — staff and anyone outside the team.',
  dimension: 'roles',
  suggestions: ['Admins and members', 'Staff and customers', 'Decide for me'],
};

@Injectable()
export class ProjectsService implements OnModuleInit {
  private readonly log = new Logger('Projects');

  constructor(private readonly prisma: PrismaService, private readonly preview: PreviewService) {}

  /**
   * Projects created before slugs became one word (the generator's app name) can never pass
   * app:check; give each a free one-word slug. Idempotent: valid slugs are left alone.
   */
  async onModuleInit() {
    const rows = await this.prisma.project.findMany({ select: { id: true, slug: true, name: true } });
    for (const r of rows.filter((x) => !/^[a-z][a-z0-9]*$/.test(x.slug))) {
      const slug = await this.freeSlug(r.slug.replace(/-/g, ''));
      await this.prisma.project.update({ where: { id: r.id }, data: { slug } });
      this.log.log(`renamed project slug "${r.slug}" → "${slug}" (the generator needs one lowercase word)`);
    }
  }

  /* ---------- access ---------- */

  private visible(user: AuthUser): Prisma.ProjectWhereInput {
    return user.role === 'ADMIN' ? {} : { ownerId: user.id };
  }

  async find(user: AuthUser, slug: string): Promise<ProjectRow> {
    const p = await this.prisma.project.findFirst({ where: { slug, ...this.visible(user) } });
    if (!p) throw new NotFoundException('No such project');
    return p;
  }

  /* ---------- views ---------- */

  async latestBrief(projectId: string) {
    return this.prisma.brief.findFirst({ where: { projectId }, orderBy: { version: 'desc' } });
  }

  /** The demo accounts of a generated app (its manifest's frontend.auth.demoAccounts). */
  logins(slug: string): { label: string; email: string; password: string }[] {
    try {
      const m = JSON.parse(readFileSync(path.join(SPECS, slug, `${slug}.manifest.json`), 'utf8'));
      const list = m?.frontend?.auth?.demoAccounts;
      return Array.isArray(list)
        ? list.filter((a) => a?.email && a?.password).map((a) => ({ label: String(a.label ?? a.email), email: String(a.email), password: String(a.password) }))
        : [];
    } catch {
      return [];
    }
  }

  async view(p: ProjectRow, cache?: { jobs?: BuildJob[]; brief?: BriefRow | null }): Promise<ProjectView> {
    const jobs = cache?.jobs ?? (await this.prisma.buildJob.findMany({ where: { projectId: p.id }, orderBy: { number: 'desc' } }));
    const brief = cache?.brief !== undefined ? cache.brief : await this.latestBrief(p.id);
    const last = jobs[0];
    const running = jobs.some((j) => j.status === 'RUNNING' || j.status === 'QUEUED');
    const status = p.archived ? 'ARCHIVED'
      : running ? 'BUILDING'
      : last?.status === 'PASSED' && last.briefVersion === brief?.version ? 'LIVE'
      : last?.status === 'FAILED' && last.briefVersion === brief?.version ? 'FAILED'
      : brief?.approvedAt ? 'READY' : 'DRAFTING';
    const passed = jobs.find((j) => j.status === 'PASSED');
    return {
      id: p.id, slug: p.slug, name: p.name, oneLiner: p.oneLiner, status,
      coverage: brief?.coverage ?? 0, briefVersion: brief?.version ?? 1,
      lastBuild: last ? { number: last.number, status: last.status, endedAt: iso(last.endedAt) } : null,
      preview: passed ? { webUrl: `http://localhost:${passed.webPort}`, awake: this.preview.isRunning(p.slug), logins: this.logins(p.slug) } : null,
      accent: accentFor(p.slug), createdAt: p.createdAt.toISOString(), updatedAt: p.updatedAt.toISOString(),
    };
  }

  async list(user: AuthUser): Promise<ProjectView[]> {
    const rows = await this.prisma.project.findMany({ where: this.visible(user), orderBy: { updatedAt: 'desc' } });
    return Promise.all(rows.map((p) => this.view(p)));
  }

  async get(user: AuthUser, slug: string) {
    const p = await this.find(user, slug);
    this.preview.touch(slug);
    return this.view(p);
  }

  touch(projectId: string) {
    return this.prisma.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } });
  }

  /* ---------- create / patch ---------- */

  /**
   * A slug free in the database and on disk (specs/ and gen-projects/ may hold hand-made apps). It is
   * also the generated app's name, and the generator wants one lowercase word (app.name must match
   * /^[a-z][a-z0-9]*$/ and equal the spec folder), so no hyphens.
   */
  private async freeSlug(name: string) {
    let base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '').slice(0, 32);
    if (!/^[a-z]/.test(base)) base = `app${base}`;
    const taken = async (s: string) => existsSync(path.join(SPECS, s)) || existsSync(path.join(GEN, s)) || !!(await this.prisma.project.findUnique({ where: { slug: s } }));
    if (!(await taken(base))) return base;
    for (let i = 1; i < 100; i++) {
      const s = i === 1 ? `${base}studio` : `${base}studio${i}`;
      if (!(await taken(s))) return s;
    }
    throw new BadRequestException('Could not find a free name for this project');
  }

  async create(user: AuthUser, line: string): Promise<ProjectRow> {
    const text = line.trim();
    if (text.length < 8) throw new BadRequestException('Say a little more about what you want to build');
    const name = nameFromLine(text);
    const slug = await this.freeSlug(name);
    const brief = emptyBrief();
    brief.app.name = name;
    brief.app.slug = slug;
    brief.app.oneLiner = text;
    return this.prisma.project.create({
      data: {
        slug, name, oneLiner: text, ownerId: user.id,
        briefs: { create: { version: 1, data: brief as unknown as Prisma.InputJsonValue, coverage: coverage(brief).total } },
        messages: { create: { role: 'PERSON', text } },
      },
    });
  }

  async patch(user: AuthUser, slug: string, body: { name?: unknown; archived?: unknown }) {
    const p = await this.find(user, slug);
    const data: Prisma.ProjectUpdateInput = {};
    if (typeof body.name === 'string' && body.name.trim()) data.name = body.name.trim().slice(0, 120);
    if (typeof body.archived === 'boolean') data.archived = body.archived;
    return this.view(await this.prisma.project.update({ where: { id: p.id }, data }));
  }

  /* ---------- messages ---------- */

  messageView(m: MessageRow) {
    return {
      id: m.id, role: m.role, text: m.text, dimension: m.dimension ?? null,
      suggestions: Array.isArray(m.suggestions) ? (m.suggestions as string[]) : [],
      createdAt: m.createdAt.toISOString(),
    };
  }

  async messages(user: AuthUser, slug: string) {
    const p = await this.find(user, slug);
    const rows = await this.prisma.message.findMany({ where: { projectId: p.id }, orderBy: { createdAt: 'asc' } });
    return rows.map((m) => this.messageView(m));
  }

  async addMessage(projectId: string, m: { role: 'STUDIO' | 'PERSON' | 'SYSTEM'; text: string; dimension?: string | null; suggestions?: string[] }) {
    const row = await this.prisma.message.create({
      data: { projectId, role: m.role, text: m.text, dimension: m.dimension ?? null, suggestions: (m.suggestions ?? []) as Prisma.InputJsonValue },
    });
    await this.touch(projectId);
    return row;
  }

  /* ---------- briefs ---------- */

  briefData(row: BriefRow): Brief {
    return briefSchema.parse(row.data);
  }

  briefVersionView(row: BriefRow) {
    return { version: row.version, data: this.briefData(row), coverage: row.coverage, approvedAt: iso(row.approvedAt), createdAt: row.createdAt.toISOString() };
  }

  async briefView(user: AuthUser, slug: string, version?: number) {
    const p = await this.find(user, slug);
    const all = await this.prisma.brief.findMany({ where: { projectId: p.id }, orderBy: { version: 'asc' } });
    if (!all.length) throw new NotFoundException('This project has no brief');
    const cur = (version && all.find((v) => v.version === version)) || all[all.length - 1];
    const data = this.briefData(cur);
    return {
      ...this.briefVersionView(cur),
      detail: coverage(data),
      lint: lint(data),
      versions: all.map((v) => ({ version: v.version, coverage: v.coverage, approvedAt: iso(v.approvedAt), createdAt: v.createdAt.toISOString() })),
    };
  }

  /**
   * Edit the working Brief: the latest version while unapproved, or a new version after approval.
   * `patches` are applied in order (each validated); `data` replaces the whole Brief.
   */
  async writeBrief(project: ProjectRow, change: { patches: BriefPatch[] } | { data: unknown }) {
    const cur = await this.latestBrief(project.id);
    if (!cur) throw new NotFoundException('This project has no brief');
    let next: Brief;
    try {
      next = 'patches' in change ? change.patches.reduce(applyPatch, this.briefData(cur)) : briefSchema.parse(change.data);
    } catch (e) {
      const why = e instanceof z.ZodError
        ? e.issues.slice(0, 3).map((i) => `${i.path.join('.') || 'brief'}: ${i.message}`).join('; ')
        : e instanceof Error ? e.message.slice(0, 300) : '';
      throw new BadRequestException(`That change doesn’t fit the brief${why ? ` — ${why}` : ''}`);
    }
    const json = next as unknown as Prisma.InputJsonValue;
    const cov = coverage(next).total;
    const row = cur.approvedAt
      ? await this.prisma.brief.create({ data: { projectId: project.id, version: cur.version + 1, data: json, coverage: cov } })
      : await this.prisma.brief.update({ where: { id: cur.id }, data: { data: json, coverage: cov } });
    await this.prisma.project.update({
      where: { id: project.id },
      data: { name: next.app.name?.trim() || project.name, oneLiner: next.app.oneLiner?.trim() || project.oneLiner },
    });
    return row;
  }

  async patchBrief(user: AuthUser, slug: string, body: { patches?: unknown; data?: unknown }) {
    const p = await this.find(user, slug);
    if (Array.isArray(body.patches)) {
      const patches = body.patches.map((x) => {
        if (!x || typeof (x as BriefPatch).path !== 'string') throw new BadRequestException('Each patch needs a path and a value');
        return { path: (x as BriefPatch).path, value: (x as BriefPatch).value };
      });
      await this.writeBrief(p, { patches });
    } else if (body.data !== undefined) {
      await this.writeBrief(p, { data: body.data });
    } else {
      throw new BadRequestException('Send patches or data');
    }
    return this.briefView(user, slug);
  }
}
