import { Controller, Get, NotFoundException, Param, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { Prisma } from '@prisma/client';
import { createReadStream, existsSync } from 'node:fs';
import { extname } from 'node:path';
import { Public } from '../../common/decorators/public.decorator';
import { resolveUpload } from '../../common/storage';
import { PrismaService } from '../../prisma/prisma.service';
import { CarPublic, type CarPublicDto } from '../carrental.schema';

/**
 * [owned] The anonymous read surface behind the public /cars page.
 *
 * Why this exists next to the generated `CarPublicController`
 * (`/carrental/shop/cars`): that one lists EVERY car — retired, rented and in
 * maintenance included — and a module without a storefront gets no public
 * route for photo bytes at all (the back office reads uploads through an
 * authenticated proxy, which an anonymous visitor cannot use).
 *
 * The field whitelist is NOT restated here: it is derived from the generated
 * `CarPublic` schema, i.e. from `ui.public` in carrental.def.ts. A column added
 * to Car later stays private until someone names it there.
 */
const PUBLIC_SELECT = Object.fromEntries(Object.keys(CarPublic.shape).map((key) => [key, true])) as Prisma.CarSelect;

/** Only a car the public page actually lists may have its photo served. */
const LISTED: Prisma.CarWhereInput = { status: 'AVAILABLE' };

const CONTENT_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

@Controller('carrental/public')
export class CarrentalPublicController {
  constructor(private prisma: PrismaService) {}

  /** Cars a visitor could rent right now: fleet status AVAILABLE, cheapest
   *  first. `?category=SUV` narrows; an unknown category is simply ignored. */
  @Public()
  @Get('cars')
  async availableCars(@Query('category') category?: string): Promise<CarPublicDto[]> {
    const parsed = category ? CarPublic.shape.category.safeParse(category) : undefined;
    const rows = await this.prisma.car.findMany({
      where: { ...LISTED, ...(parsed?.success ? { category: parsed.data } : {}) },
      select: PUBLIC_SELECT,
      orderBy: [{ dailyRateCents: 'asc' }, { name: 'asc' }],
      take: 100,
    });
    return rows as unknown as CarPublicDto[];
  }

  /** Public bytes for a listed car's photo — never a blanket uploads route. */
  @Public()
  @Get('photos/:key')
  async photo(@Param('key') key: string, @Res() res: Response): Promise<void> {
    const path = resolveUpload(key); // 400 on a malformed key, before any lookup
    const listed = await this.prisma.car.count({ where: { ...LISTED, photo: key } });
    if (listed === 0 || !existsSync(path)) throw new NotFoundException('photo not found');
    res.setHeader('Content-Type', CONTENT_TYPES[extname(key).toLowerCase()] ?? 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // An uploaded SVG is a document that can carry script. Opened directly it
    // would run in the API's origin; sandboxed, it is only ever a picture.
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    createReadStream(path).pipe(res);
  }
}
