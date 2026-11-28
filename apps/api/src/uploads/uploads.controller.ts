/**
 * Upload and download for `image`/`file` fields.
 *
 * Neither route is `@Public()`. The global JwtAuthGuard applies, so a file is
 * reachable only with a session — the web app reaches it through a same-origin
 * proxy that forwards the caller's cookie (`web/src/app/api/files/[key]`).
 *
 * Known ceiling, stated rather than implied: any signed-in user can read any
 * key they know. The storage layer deliberately has no idea which entity or row
 * owns a key, so per-record authorisation is not possible here. An app holding
 * clinical or financial documents should add an ownership check before it ships.
 */
import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { createReadStream, existsSync } from 'node:fs';
import { extname } from 'node:path';
import { maxUploadBytes, resolveUpload, saveUpload } from '../common/storage';

/** Enough to serve what an app actually stores; anything else downloads. */
const CONTENT_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.csv': 'text/csv',
  '.txt': 'text/plain',
};

/**
 * Programs and scripts are never taken: a stored `.exe` or `.sh` could be handed to someone else as a download
 * (QA 2026-11-28: an import form stored "virus.exe").
 */
const REFUSED = /\.(exe|msi|bat|cmd|com|scr|pif|cpl|sh|bash|ps1|psm1|vbs|vbe|wsf|jar|apk|app|dmg|dll|so|dylib|bin|run|html?|xhtml|php|jsp|asp|aspx)$/i;
const REFUSED_MIME = /^(application\/(x-msdownload|x-msdos-program|x-executable|x-sh|x-bat|java-archive|vnd\.android\.package-archive|x-apple-diskimage)|text\/html)/i;

interface MulterFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Controller('uploads')
export class UploadsController {
  @Post()
  // The cap is enforced by multer's own `limits`, so an oversize body is cut
  // off during upload rather than buffered in full and rejected afterwards.
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxUploadBytes() } }))
  async upload(@UploadedFile() file: MulterFile | undefined, @Query('kind') kind?: string) {
    if (!file) throw new BadRequestException('no file uploaded (expected multipart field "file")');
    if (REFUSED.test(file.originalname) || REFUSED_MIME.test(file.mimetype)) {
      throw new BadRequestException('this kind of file can\'t be uploaded (programs and scripts are refused)');
    }
    if (kind === 'image' && !file.mimetype.startsWith('image/')) {
      throw new BadRequestException(`expected an image, got ${file.mimetype}`);
    }
    const key = await saveUpload(file);
    return { key, filename: file.originalname, size: file.size, mime: file.mimetype };
  }

  @Get(':key')
  download(@Param('key') key: string, @Res() res: Response) {
    // resolveUpload throws on anything that isn't a plain key — traversal is
    // refused before the filesystem is touched.
    const path = resolveUpload(key);
    if (!existsSync(path)) throw new NotFoundException('file not found');
    res.setHeader('Content-Type', CONTENT_TYPES[extname(key).toLowerCase()] ?? 'application/octet-stream');
    createReadStream(path).pipe(res);
  }
}
