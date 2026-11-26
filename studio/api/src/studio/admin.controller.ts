import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { PreviewService } from './preview.service';
import { SettingsService } from './settings.service';

/** /apis/v1/studio/admin — build limits and running previews (admins only). */
@Controller('studio/admin')
@Roles('ADMIN')
export class AdminController {
  constructor(private readonly settings: SettingsService, private readonly preview: PreviewService, private readonly prisma: PrismaService) {}

  @Get('settings')
  get() {
    return this.settings.view();
  }

  @Patch('settings')
  update(@Body() body: Record<string, unknown>) {
    return this.settings.update((body ?? {}) as Parameters<SettingsService['update']>[0]);
  }

  @Get('containers')
  async containers() {
    const running = this.preview.list();
    const projects = await this.prisma.project.findMany({ where: { slug: { in: running.map((p) => p.slug) } }, select: { slug: true, name: true } });
    return running.map((p) => ({
      id: `preview_${p.slug}`,
      projectSlug: p.slug,
      projectName: projects.find((x) => x.slug === p.slug)?.name ?? p.slug,
      webPort: p.webPort,
      apiPort: p.apiPort,
      startedAt: new Date(p.startedAt).toISOString(),
      state: Date.now() - p.lastSeen > 5 * 60_000 ? 'idle' : 'running',
    }));
  }

  @Post('containers/:slug/stop')
  @HttpCode(200)
  async stop(@Param('slug') slug: string) {
    await this.preview.stop(slug);
    this.preview.dropCache(slug);   // stopped by hand: for good (its build cache goes too; the next start compiles again)
    return this.containers();
  }
}
