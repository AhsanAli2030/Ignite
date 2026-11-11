import { BadRequestException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { AppRegistry } from './registry';
import type { Actor } from './types';

export type ReadQuery = Record<string, string | undefined>;
export type ReadRow = { id: string } & Record<string, unknown>;

/** A named read: rows worked out by the server for this moment, which a page can list. */
export interface ReadDef {
  public: boolean;
  roles: string[];
  required: string[];
  run: (q: ReadQuery, actor: Actor | undefined) => Promise<ReadRow[]>;
}

@Injectable()
export class ReadsService {
  constructor(private registry: AppRegistry) {}

  async run(name: string, actor: Actor | undefined, q: ReadQuery): Promise<{ data: ReadRow[]; total: number }> {
    const read = this.registry.reads.get(name);
    if (!read) throw new NotFoundException({ message: `No read "${name}"`, statusCode: 404 });
    if (!read.public) {
      if (!actor) throw new UnauthorizedException({ message: 'Please sign in', statusCode: 401 });
      if (!read.roles.includes(actor.role)) throw new ForbiddenException({ message: 'You are not allowed to do that', statusCode: 403 });
    }
    for (const k of read.required) if (q[k] === undefined || q[k] === '') throw new BadRequestException({ message: `"${k}" is required`, statusCode: 400 });
    const data = await read.run(q, actor);
    return { data, total: data.length };
  }
}
