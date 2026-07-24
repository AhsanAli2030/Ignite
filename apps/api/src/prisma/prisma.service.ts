import { Injectable } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import { createPrismaAdapter } from "./create-prisma-adapter";

// ponytail: no eager $connect — the API must boot before MySQL is up;
// Prisma connects lazily on first query.
@Injectable()
export class PrismaService extends PrismaClient {
  constructor() {
    super({ adapter: createPrismaAdapter() });
  }
}
