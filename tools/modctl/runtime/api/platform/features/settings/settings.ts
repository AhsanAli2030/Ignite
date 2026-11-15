/**
 * L8: settings an admin changes while the app runs (`editable` in backend.settings; a yes/no one is a feature flag).
 * At start the saved values replace the spec's in the one settings object every compiled rule reads (`S`), so a change
 * counts at once, everywhere, and survives a restart. Each change is checked against the setting's type, kept with who
 * made it, and pushed to open pages (they re-read).
 *
 *   GET   /settings/editable        the settings this person may change, with their values and the spec's defaults
 *   PATCH /settings/:key { value }  change one (its type checked)
 */
import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Logger, NotFoundException, OnApplicationBootstrap, Param, Patch } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../../../common/decorators/current-user.decorator';
import { PrismaService } from '../../../prisma/prisma.service';
import { LiveBus } from '../../live';
import { AppRegistry } from '../../registry';
import { parseIsoParts } from '../../value-utils';
import type { Actor, EditableSetting } from '../../types';

export type { EditableSetting } from '../../types';

@Injectable()
export class SettingsService implements OnApplicationBootstrap {
  private readonly log = new Logger('Settings');

  constructor(
    private prisma: PrismaService,
    private registry: AppRegistry,
    private live: LiveBus,
  ) {}

  /** The saved values over the spec's, before any request is served. */
  async onApplicationBootstrap(): Promise<void> {
    const editable = this.registry.editableSettings ?? {};
    const rows = await this.prisma.appSetting.findMany();
    for (const r of rows) {
      const def = editable[r.key];
      if (!def) continue;
      try {
        this.registry.settings[r.key] = this.check(def, r.value);
      } catch {
        this.log.warn(`a saved ${r.key} is no longer a valid ${def.type}: the spec's value holds`);
      }
    }
  }

  /** A value for a setting of this type, or a 400 saying why not. */
  private check(def: EditableSetting, v: unknown): unknown {
    const bad = (what: string) => {
      throw new BadRequestException({ message: `${def.label} must be ${what}`, statusCode: 400, errors: [{ path: ['value'], message: `Must be ${what}` }] });
    };
    if (def.type === 'int' || def.type === 'money') {
      if (typeof v !== 'number' || !Number.isInteger(v)) bad('a whole number');
      if (def.type === 'money' && (v as number) < 0) bad('zero or more');
      return v;
    }
    if (def.type === 'boolean') {
      if (typeof v !== 'boolean') bad('yes or no');
      return v;
    }
    if (typeof v !== 'string') bad('text');
    if (def.type === 'duration') {
      try {
        parseIsoParts(v as string);
      } catch {
        bad('a duration like PT30M or P2D');
      }
    }
    if ((v as string).length > 2000) bad('at most 2000 characters');
    return v;
  }

  list(actor: Actor) {
    const editable = this.registry.editableSettings ?? {};
    return Object.entries(editable)
      .filter(([, d]) => d.roles.includes(actor.role))
      .map(([key, d]) => ({ key, type: d.type, label: d.label, hint: d.hint ?? null, value: this.registry.settings[key], default: d.default }));
  }

  async set(actor: Actor, key: string, value: unknown) {
    const def = this.registry.editableSettings?.[key];
    if (!def) throw new NotFoundException({ message: `No setting "${key}" can be changed`, statusCode: 404 });
    if (!def.roles.includes(actor.role)) throw new ForbiddenException({ message: 'You are not allowed to change this setting', statusCode: 403 });
    const v = this.check(def, value);
    await this.prisma.appSetting.upsert({ where: { key }, create: { key, value: v as never, updatedById: actor.id }, update: { value: v as never, updatedById: actor.id } });
    this.registry.settings[key] = v;
    // pages re-read what depends on it
    this.live.touched('AppSetting');
    return { key, value: v };
  }
}

@Controller('settings')
export class SettingsController {
  constructor(private settings: SettingsService) {}

  @Get('editable')
  list(@CurrentUser() user: AuthUser) {
    return this.settings.list(user);
  }

  @Patch(':key')
  set(@CurrentUser() user: AuthUser, @Param('key') key: string, @Body() body: { value?: unknown }) {
    return this.settings.set(user, key, body?.value);
  }
}
