import { Injectable } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";

// ponytail: no eager $connect — the API must boot before MySQL is up;
// Prisma connects lazily on first query.
@Injectable()
export class PrismaService extends PrismaClient {}
