/**
 * Part of the chassis, not a generated module — every app gets it whether or
 * not any def declares a file field.
 *
 * The alternative was pinning it per file-bearing module, but pins are not
 * reference-counted: removing one such module would unpin the uploads routes
 * while another module still needed them. Two routes in the host frame is a
 * cheaper answer than refcounting pins.
 */
import { Module } from '@nestjs/common';
import { UploadsController } from './uploads.controller';

@Module({ controllers: [UploadsController] })
export class UploadsModule {}
