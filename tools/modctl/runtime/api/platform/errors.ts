import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ConflictException,
  ExceptionFilter,
  ForbiddenException,
  HttpException,
  HttpStatus,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '../prisma/client';
import type { Response } from 'express';

/**
 * P26: a body zod refused, as a 400 that says which field is wrong and why (`errors: [{ path, message }]`), so a form
 * shows each message beside its field; `message` keeps the whole story in one line.
 */
export function badInput(err: unknown): BadRequestException {
  const issues = (err as { issues?: { path: PropertyKey[]; message: string }[] })?.issues ?? [];
  const message = issues.length ? issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)).join('; ') : 'Invalid input';
  return new BadRequestException({ message, statusCode: 400, errors: issues.map((i) => ({ path: i.path.map((p) => String(p)), message: i.message })) });
}

/** Throw an HTTP error with a business message (compiled `assert`/`pre` use this). */
export function httpError(status: number, message: string, details?: Record<string, unknown>): HttpException {
  const body = { message, statusCode: status, ...(details ?? {}) };
  switch (status) {
    case 400:
      return new BadRequestException(body);
    case 403:
      return new ForbiddenException(body);
    case 404:
      return new NotFoundException(body);
    case 422:
      return new UnprocessableEntityException(body);
    case 409:
      return new ConflictException(body);
    default:
      return new HttpException(body, status);
  }
}

/**
 * Database errors as client errors instead of 500s:
 * unique → 409, FK → 409 on delete / 400 otherwise, not found → 404,
 * value too long/out of range → 400, write conflict → 409.
 */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  catch(err: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<{ method?: string }>();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Database error';
    const target = (err.meta?.target ?? err.meta?.field_name ?? err.meta?.modelName) as unknown;
    switch (err.code) {
      case 'P2002':
        status = HttpStatus.CONFLICT;
        message = `Already exists${target ? ` (${Array.isArray(target) ? target.join(', ') : String(target)})` : ''}`;
        break;
      case 'P2003':
        status = req.method === 'DELETE' ? HttpStatus.CONFLICT : HttpStatus.BAD_REQUEST;
        message = req.method === 'DELETE' ? 'It is still referenced by other records' : 'A referenced record does not exist';
        break;
      case 'P2025':
        status = HttpStatus.NOT_FOUND;
        message = 'Not found';
        break;
      case 'P2000':
      case 'P2020':
        status = HttpStatus.BAD_REQUEST;
        message = 'A value is too long or out of range';
        break;
      case 'P2034':
        status = HttpStatus.CONFLICT;
        message = 'The record changed concurrently — please retry';
        break;
      default:
        // eslint-disable-next-line no-console
        console.error(err);
    }
    res.status(status).json({ statusCode: status, message, code: err.code });
  }
}
