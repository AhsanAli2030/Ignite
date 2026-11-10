import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "./client";
import { createPrismaAdapter } from "./create-prisma-adapter";
import { ADDED_COLUMNS, checkSchema } from "./schema-check";

// ponytail: no eager $connect — the API must boot before MySQL is up;
// Prisma connects lazily on first query.
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  constructor() {
    super({ adapter: createPrismaAdapter() });
  }

  /** Once, at start: a database that has not had `prisma:push` stops the API with the words that fix it, instead of failing every query of a table later. */
  async onModuleInit() {
    const tables = Object.keys(ADDED_COLUMNS).map((t) => `'${t}'`).join(", ");
    await checkSchema(
      () => this.$queryRawUnsafe<{ tbl: string; col: string }[]>(`SELECT TABLE_NAME AS tbl, COLUMN_NAME AS col FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (${tables})`),
      new Logger("Schema"),
    );
  }
}
