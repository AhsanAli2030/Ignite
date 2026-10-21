import { Module } from '@nestjs/common';
import { CarrentalPublicController } from './carrental-public.controller';

/**
 * [owned] Bespoke API code for the "carrental" module. The generator
 * NEVER writes into custom/ — this file is scaffolded once and is yours.
 *
 * CarrentalModule imports this unconditionally, so anything registered here
 * is wired from the first line. It carries the anonymous endpoints behind the
 * public /cars page (see carrental-public.controller.ts). PrismaService comes
 * from the global PrismaModule, so nothing needs importing.
 */
@Module({
  controllers: [CarrentalPublicController],
})
export class CarrentalCustomModule {}
