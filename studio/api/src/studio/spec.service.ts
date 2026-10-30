import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { SPECS } from './paths';
import { ProjectsService } from './projects.service';

export type SpecNode = { name: string; path: string; kind: 'dir' | 'md' | 'json'; children?: SpecNode[] };

const ORDER = ['README.md', 'SPEC.md', 'modules', 'data-model.md', 'access.md', 'flows.md', 'redesign.md', 'design.md', 'elements.md'];
const order = (n: string) => { const i = ORDER.indexOf(n); return i === -1 ? (n.endsWith('.json') ? 50 : 40) : i; };

/** The spec folder a build wrote (specs/<slug>), read from disk once a build has passed. */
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
    if (!jobs.length || !existsSync(root)) return { tree: null, builds: [] };
    return {
      tree: this.walk(root),
      builds: jobs.map((j) => ({ jobId: j.id, number: j.number, briefVersion: j.briefVersion, endedAt: j.endedAt?.toISOString() ?? null })),
    };
  }

  async file(user: AuthUser, slug: string, rel: string | undefined) {
    if (!rel) throw new BadRequestException('Which file?');
    const p = await this.projects.find(user, slug);
    if (!(await this.passed(p.id)).length) throw new NotFoundException('No spec yet');
    const root = path.join(SPECS, p.slug);
    const abs = path.resolve(root, rel);
    const inside = path.relative(root, abs);
    if (!inside || inside.startsWith('..') || path.isAbsolute(inside) || !/\.(md|json)$/.test(abs)) throw new BadRequestException('That file isn’t part of the spec');
    if (!existsSync(abs) || !statSync(abs).isFile()) throw new NotFoundException('No such file');
    return { path: rel, content: readFileSync(abs, 'utf8') };
  }
}
