import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { REPO, SPECS } from './paths';
import { ProjectsService } from './projects.service';
import { designTokens, fontFamilies, type ScreensPlan } from './shared';

export type SpecNode = { name: string; path: string; kind: 'dir' | 'md' | 'json'; children?: SpecNode[] };

const ORDER = ['README.md', 'SPEC.md', 'modules', 'data-model.md', 'access.md', 'flows.md', 'redesign.md', 'design.md', 'elements.md'];
const order = (n: string) => { const i = ORDER.indexOf(n); return i === -1 ? (n.endsWith('.json') ? 50 : 40) : i; };

let families: Record<string, string> | null = null;
/** The generator's font list, read once: a look names fonts by key, the Brief shows them in their Google family. */
const familiesOf = () => {
  const f = path.join(REPO, 'tools', 'modctl', 'src', 'app', 'fonts.ts');
  return (families ??= existsSync(f) ? fontFamilies(readFileSync(f, 'utf8')) : {});
};

/** The spec folder (specs/<slug>): written by the Spec stage, completed by the Build. */
@Injectable()
export class SpecService {
  constructor(private readonly prisma: PrismaService, private readonly projects: ProjectsService) {}

  private walk(abs: string, rel = ''): SpecNode[] {
    return readdirSync(abs)
      .filter((n) => !n.startsWith('.'))
      .sort((a, b) => order(a) - order(b) || a.localeCompare(b))
      .flatMap((n): SpecNode[] => {
        const full = path.join(abs, n);
        const p = rel ? `${rel}/${n}` : n;
        if (statSync(full).isDirectory()) return [{ name: n, path: p, kind: 'dir', children: this.walk(full, p) }];
        if (n.endsWith('.md')) return [{ name: n, path: p, kind: 'md' }];
        if (n.endsWith('.json')) return [{ name: n, path: p, kind: 'json' }];
        return [];
      });
  }

  private async passed(projectId: string) {
    return this.prisma.buildJob.findMany({ where: { projectId, status: 'PASSED' }, orderBy: { number: 'desc' } });
  }

  async tree(user: AuthUser, slug: string) {
    const p = await this.projects.find(user, slug);
    const jobs = await this.passed(p.id);
    const root = path.join(SPECS, p.slug);
    if (!existsSync(root)) return { tree: null, builds: [] };
    return {
      tree: this.walk(root),
      builds: jobs.map((j) => ({ jobId: j.id, number: j.number, briefVersion: j.briefVersion, endedAt: j.endedAt?.toISOString() ?? null })),
    };
  }

  async file(user: AuthUser, slug: string, rel: string | undefined) {
    if (!rel) throw new BadRequestException('Which file?');
    const p = await this.projects.find(user, slug);
    const root = path.join(SPECS, p.slug);
    if (!existsSync(root)) throw new NotFoundException('No spec yet');
    const abs = path.resolve(root, rel);
    const inside = path.relative(root, abs);
    if (!inside || inside.startsWith('..') || path.isAbsolute(inside) || !/\.(md|json)$/.test(abs)) throw new BadRequestException('That file isn’t part of the spec');
    if (!existsSync(abs) || !statSync(abs).isFile()) throw new NotFoundException('No such file');
    return { path: rel, content: readFileSync(abs, 'utf8') };
  }

  /**
   * The data part of the spec on disk — roles, entities, workflow files, and the demo data's size —
   * for the Spec page when no run is streaming (a finished run, an older project). Null before any.
   */
  async model(user: AuthUser, slug: string) {
    const p = await this.projects.find(user, slug);
    const root = path.join(SPECS, p.slug);
    const file = path.join(root, `${p.slug}.manifest.json`);
    if (!existsSync(file)) return null;
    const read = (f: string) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
    const m = read(file);
    const wfDir = path.join(root, 'workflows');
    const workflows = existsSync(wfDir) ? readdirSync(wfDir).filter((f) => f.endsWith('.json')).sort().map((f) => read(path.join(wfDir, f))).filter(Boolean) : [];
    const users = (read(path.join(root, 'seed', 'users.json'))?.users ?? []) as { email: string; password: string; role: string; firstName: string; lastName: string }[];
    const catalog = (read(path.join(root, 'seed', 'catalog.json')) ?? {}) as Record<string, unknown[]>;
    const counts = Object.fromEntries(Object.entries(catalog).filter(([k, v]) => k !== '$schema' && Array.isArray(v)).map(([k, v]) => [k, v.length]));
    const look = read(path.join(root, 'look.json')) as { seed?: Record<string, string>; summary?: string; fromPerson?: boolean; facets?: { key: string; text: string }[]; source?: { kind: 'reused' | 'new'; text: string }; library?: { id: string }; sharedLibrary?: { saved: boolean; text: string } } | null;
    return {
      roles: m?.backend?.roles ?? [],
      entities: m?.backend?.entities ?? [],
      workflows,
      hasFrontend: !!m?.frontend,
      // what decides the built-in tables beyond entities and workflows: chat, and notifications shown on a page
      chat: !!m?.backend?.chat,
      ui: m?.frontend ? { navbar: m.frontend.navbar ?? null, pages: m.frontend.pages ?? null, views: m.frontend.views ?? null } : null,
      // the app's look (chosen in the Spec stage, or by an older build) and the direction it was drawn from
      look: m?.frontend?.design ? designTokens(m.frontend.design, m.frontend.theme, familiesOf()) : null,
      lookDirection: look?.summary ?? null,
      // where the design came from, and whether it joined the shared library (a build from before these were recorded says less)
      designSource: look?.source ?? (look?.library ? { kind: 'reused' as const, text: 'Reused a saved design.' } : look?.seed ? { kind: 'new' as const, text: 'New design, made for this app.' } : null),
      sharedLibrary: look?.sharedLibrary ?? null,
      // the direction facet by facet (the person's own words first, when they described the look)
      direction: look?.seed ? { summary: look.summary ?? '', fromPerson: !!look.fromPerson, facets: look.facets ?? Object.entries(look.seed).map(([key, text]) => ({ key, text })) } : null,
      // every page and the way around them, as the screens agent planned them (and the app has them now)
      screens: (read(path.join(root, 'screens.json')) as ScreensPlan | null) ?? null,
      // the app's pages, for the Preview's page picker (routes with a [param] need a record to open)
      pages: ((m?.frontend?.pages ?? []) as { id: string; title?: string; path?: string; roles?: string; surface?: string }[])
        .filter((pg) => typeof pg.path === 'string')
        .map((pg) => ({ id: pg.id, title: (pg.title ?? pg.id).replace(/\{[^}]*\}/g, '').trim() || pg.id, path: pg.path!, roles: pg.roles ?? null, surface: pg.surface ?? null, param: pg.path!.includes('[') })),
      seed: {
        counts,
        rows: Object.values(counts).reduce((a, b) => a + b, 0),
        users: users.length,
        demo: users.filter((u, i) => users.findIndex((x) => x.role === u.role) === i),
        sample: Object.fromEntries(Object.entries(catalog).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.slice(0, 8)])),
      },
    };
  }
}
