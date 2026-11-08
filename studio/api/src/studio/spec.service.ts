import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { SPECS } from './paths';
import { ProjectsService } from './projects.service';
import { readSpecModel } from './spec-disk';
import { readSpecFile, serve, versionsOf, walkSpec, type SpecNode } from './spec-versions';

/** The spec folder (specs/<slug>): written by the Spec stage, completed by the Build, and kept per version as each job passes (spec-versions.ts). */
@Injectable()
export class SpecService {
  constructor(private readonly prisma: PrismaService, private readonly projects: ProjectsService) {}

  /** The project's passed jobs, newest first. */
  private async passed(projectId: string) {
    return this.prisma.buildJob.findMany({ where: { projectId, status: 'PASSED' }, orderBy: { number: 'desc' } });
  }

  /** The folder `version` reads from, with the project's versions; a refusal is the API's own sentence. */
  private async where(user: AuthUser, slug: string, version: string | undefined) {
    const p = await this.projects.find(user, slug);
    const jobs = await this.passed(p.id);
    const versions = versionsOf(jobs);
    const live = path.join(SPECS, p.slug);
    const at = serve(versions, version, live);
    if ('status' in at) throw at.status === 400 ? new BadRequestException(at.message) : new NotFoundException(at.message);
    return { jobs, versions, live, ...at };
  }

  async tree(user: AuthUser, slug: string, version?: string) {
    const { jobs, versions, root, version: served } = await this.where(user, slug, version);
    const none = { tree: null, builds: [], versions, version: served };
    if (!existsSync(root)) return none;
    let tree: SpecNode[];
    try {
      tree = walkSpec(root);
    } catch {
      // a snapshot that cannot be listed any more is not kept, whatever it was when the list was made
      throw new NotFoundException('That version wasn’t kept.');
    }
    return {
      tree, versions, version: served,
      builds: jobs.map((j) => ({ jobId: j.id, number: j.number, briefVersion: j.briefVersion, endedAt: j.endedAt?.toISOString() ?? null })),
    };
  }

  async file(user: AuthUser, slug: string, rel: string | undefined, version?: string) {
    if (!rel) throw new BadRequestException('Which file?');
    const { root, version: served } = await this.where(user, slug, version);
    if (!existsSync(root)) throw new NotFoundException(served === null ? 'No spec yet' : 'That version wasn’t kept.');
    const r = readSpecFile(root, rel);
    if ('status' in r) throw r.status === 400 ? new BadRequestException(r.message) : new NotFoundException(r.message);
    return { path: rel, version: served, content: r.content };
  }

  /** The data part of the spec on disk (see `readSpecModel`), for the Spec page when no run is streaming. */
  async model(user: AuthUser, slug: string) {
    const p = await this.projects.find(user, slug);
    return readSpecModel(p.slug);
  }
}
