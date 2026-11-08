import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { DATA, SPECS } from './paths';
import { ProjectsService } from './projects.service';
import { readSpecModel } from './spec-disk';
import { readSpecFile, serve, versionJobs, versionsOf, walkSpec, type SpecNode } from './spec-versions';
import { stoppedAfter } from './shared';

/** The spec folder (specs/<slug>): written by the Spec stage, completed by the Build, and kept per version as each job passes (spec-versions.ts). */
@Injectable()
export class SpecService {
  /** Where the spec folders and the job folders are (a test points them at temp dirs). */
  readonly roots = { specs: SPECS, jobs: path.join(DATA, 'jobs') };

  constructor(private readonly prisma: PrismaService, private readonly projects: ProjectsService) {}

  /** The folder `version` reads from, with the project's versions and the run that stopped after the latest of them; a refusal is the API's own sentence. */
  private async where(user: AuthUser, slug: string, version: string | undefined) {
    const p = await this.projects.find(user, slug);
    const rows = await this.prisma.buildJob.findMany({ where: { projectId: p.id }, orderBy: { number: 'desc' } });
    const jobs = versionJobs(rows);
    const versions = versionsOf(jobs, this.roots.jobs);
    const stopped = stoppedAfter(jobs);
    const live = path.join(this.roots.specs, p.slug);
    const at = serve(versions, version, live, this.roots.jobs, !!stopped);
    if ('status' in at) throw at.status === 400 ? new BadRequestException(at.message) : new NotFoundException(at.message);
    return { passed: rows.filter((j) => j.status === 'PASSED'), versions, current: stopped, ...at };
  }

  /** What a folder that cannot be read says: the spec as it stands is not there (yet); a version's snapshot is not kept. */
  private missing = (from: 'snapshot' | 'live') => new NotFoundException(from === 'live' ? 'No spec yet' : 'That version wasn’t kept.');

  /**
   * The spec's tree and versions. `version` reads that version; with none, the spec as a run left it when one stopped after the latest
   * version (`current`: the files on disk, which that run wrote in place), else the latest version.
   */
  async tree(user: AuthUser, slug: string, version?: string) {
    const { passed, versions, current, root, version: served, from } = await this.where(user, slug, version);
    const none = { tree: null, builds: [], versions, version: served, current };
    if (!existsSync(root)) {
      if (from === 'live') return none;   // no spec on disk yet: no tree, and the versions (if any) still list
      throw this.missing(from);
    }
    let tree: SpecNode[];
    try {
      tree = walkSpec(root);
    } catch {
      throw this.missing(from);   // a folder that cannot be listed any more is not there, whatever it was when the list was made
    }
    return {
      tree, versions, version: served, current,
      builds: passed.map((j) => ({ jobId: j.id, number: j.number, briefVersion: j.briefVersion, endedAt: j.endedAt?.toISOString() ?? null })),
    };
  }

  async file(user: AuthUser, slug: string, rel: string | undefined, version?: string) {
    if (!rel) throw new BadRequestException('Which file?');
    const { root, version: served, from } = await this.where(user, slug, version);
    if (!existsSync(root)) throw this.missing(from);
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
