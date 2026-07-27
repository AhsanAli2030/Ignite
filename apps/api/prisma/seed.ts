/**
 * Seed the two demo accounts the login screen's quick-access buttons use.
 * Idempotent (upsert by email) so it can run repeatedly. Passwords are bcrypt-hashed.
 */
import "dotenv/config";
import { PrismaClient, Role } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import { createPrismaAdapter } from "../src/prisma/create-prisma-adapter";
import { seedAttendance } from "./seed-attendance";
import { seedEcommerce } from "./seed-ecommerce";
import { seedEvents } from "./seed-events";
import { seedUber } from "./seed-uber";
import { seedAirbnb } from "./seed-airbnb";

const prisma = new PrismaClient({ adapter: createPrismaAdapter() });

const demoUsers = [
  { email: "admin@codecraft.dev", password: "admin123", firstName: "Alex", lastName: "Morgan", role: Role.ADMIN },
  { email: "sam@codecraft.dev", password: "user123", firstName: "Sam", lastName: "Rivera", role: Role.USER },
];

async function main() {
  for (const u of demoUsers) {
    const passwordHash = bcrypt.hashSync(u.password, 10);
    await prisma.user.upsert({
      where: { email: u.email },
      update: { firstName: u.firstName, lastName: u.lastName, role: u.role, isActive: true },
      create: { email: u.email, passwordHash, firstName: u.firstName, lastName: u.lastName, role: u.role },
    });
    console.log(`Seeded ${u.role.padEnd(5)} ${u.email}`);
  }

  // eCommerce catalog / customers / orders (depends on the users seeded above).
  await seedAttendance(prisma);
  await seedEcommerce(prisma);
  await seedEvents(prisma);
  await seedUber(prisma);
  await seedAirbnb(prisma);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
