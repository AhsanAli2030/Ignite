import { Controller, Get, HttpCode, Param, Post, Put, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { createReadStream, existsSync } from 'node:fs';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { isPacked } from '../app-storage';
import { PreviewService } from '../preview.service';
import { ProjectsService } from '../projects.service';
import { RuntimeService, type RuntimeKind } from './runtime.service';
import { MachinesService } from '../machine/machines.service';

/** At most this much for a saved database (PGlite's gzip dump; a seeded app's is ~5 MB). */
const MAX_SAVE = 200 * 1048576;

/**
 * The browser runtime's files (runtime.service.ts). Every project route is its owner's (or an admin's): ProjectsService.find
 * answers 404 to anyone else. Kit chunks are packages only (no project's data), named by their content, so they are cached
 * for good.
 */
@ApiTags('runtime')
@Controller('studio/runtime')
export class RuntimeController {
  constructor(private projects: ProjectsService, private runtime: RuntimeService, private preview: PreviewService, private machines: MachinesService) {}

  private async kind(user: AuthUser, slug: string): Promise<RuntimeKind> {
    // (an app packed down while idle has its code made again first: app-storage.ts)
    if (isPacked(slug)) await this.preview.unpackFirst(slug);
    const p = await this.projects.find(user, slug);
    return p.kind === 'SITE' ? 'site' : 'app';
  }

  @Get('kits/:kit/:file')
  kitFile(@Param('kit') kit: string, @Param('file') file: string, @Req() req: Request, @Res() res: Response) {
    // the gzip when the browser takes it (every browser does): ~3× smaller to download
    const gz = /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? '')) && existsSync(`${this.runtime.kitFile(kit, file)}.gz`);
    const abs = gz ? `${this.runtime.kitFile(kit, file)}.gz` : this.runtime.kitFile(kit, file);
    res.setHeader('Content-Type', 'application/octet-stream');
    if (gz) res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    createReadStream(abs).pipe(res);
  }

  @Get(':slug')
  async manifest(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.runtime.manifest(await this.kind(user, slug), slug);
  }

  /**
   * The packages a project of this kind runs on in the browser, without waiting for the project (a tab mounts them while its
   * first build still runs): its own bundle when it has one, else the one every app shares.
   */
  @Get(':slug/kit')
  async kit(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.runtime.kitOf(await this.kind(user, slug), slug);
  }

  /** A tab still shows the sandbox's app (its own copy is not running yet): the sandbox is not paused under it. */
  @Post(':slug/hold')
  @HttpCode(200)
  async hold(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    await this.kind(user, slug);
    this.machines.hold(slug);
    return { held: true };
  }

  @Post(':slug/kit')
  @HttpCode(202)
  async buildKit(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.runtime.buildKit(await this.kind(user, slug), slug);
  }

  @Get(':slug/tree')
  async tree(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.runtime.tree(await this.kind(user, slug), slug);
  }

  @Get(':slug/data')
  async data(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Res() res: Response) {
    await this.kind(user, slug);
    const abs = await this.runtime.data(slug);
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Cache-Control', 'private, no-store');
    createReadStream(abs).pipe(res);
  }

  /**
   * The App tab is about to switch from the sandbox to the browser copy: the running app's database as it is now becomes the
   * newest save (what the browser copy loads), so what the person did in the sandbox comes along.
   */
  @Post(':slug/snapshot')
  @HttpCode(200)
  async snapshot(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    await this.kind(user, slug);
    return { saved: await this.machines.snapshot(slug) };
  }

  /** The App tab runs the browser copy now: the sandbox that served the app stops. */
  @Post(':slug/handover')
  @HttpCode(200)
  async handover(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    await this.kind(user, slug);
    return { stopped: this.machines.handover(slug) };
  }

  /** The page saves the app's database (the raw gzip file as the body). */
  @Put(':slug/data')
  async save(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Req() req: Request) {
    await this.kind(user, slug);
    const parts: Buffer[] = [];
    let n = 0;
    for await (const c of req as AsyncIterable<Buffer>) {
      n += c.length;
      if (n > MAX_SAVE) throw new Error('too large');
      parts.push(c);
    }
    return this.runtime.save(slug, Buffer.concat(parts));
  }
}
