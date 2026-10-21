import type { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

/**
 * [owned] A small branch library: one librarian, three members with their own
 * logins, a shelf of books, and loans in every live state — so the desk has
 * requests to issue, a loan that can be marked overdue today, and one that is
 * already overdue. Dates are relative to the seed run, so the demo never goes
 * stale.
 *
 * Idempotent: the logins are upserted; the catalogue and loans are only
 * written into an empty library.
 */
export async function seedLibrary(prisma: PrismaClient) {
  const staffPassword = await bcrypt.hash('librarian123', 10);
  const memberPassword = await bcrypt.hash('member123', 10);

  const login = (email: string, firstName: string, lastName: string, role: 'LIBRARIAN' | 'MEMBER') =>
    prisma.user.upsert({
      where: { email },
      update: {},
      create: {
        email,
        firstName,
        lastName,
        role,
        passwordHash: role === 'LIBRARIAN' ? staffPassword : memberPassword,
      },
    });

  await login('librarian@codecraft.dev', 'Lena', 'Park', 'LIBRARIAN');
  const zaraUser = await login('member@codecraft.dev', 'Zara', 'Khan', 'MEMBER');
  const omarUser = await login('omar@codecraft.dev', 'Omar', 'Farooq', 'MEMBER');
  const mayaUser = await login('maya@codecraft.dev', 'Maya', 'Chen', 'MEMBER');

  if ((await prisma.book.count()) > 0) {
    console.log('Seeded library (already present)');
    return;
  }

  const today = new Date();
  const day = (offset: number) =>
    new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + offset));
  const at = (offset: number, hour = 10) => new Date(day(offset).getTime() + hour * 3_600_000);

  const books = [
    { title: 'The Hobbit', author: 'J.R.R. Tolkien', genre: 'FICTION', publishedYear: 1937, shelf: 'F-TOL', totalCopies: 3 },
    { title: 'Pride and Prejudice', author: 'Jane Austen', genre: 'FICTION', publishedYear: 1813, shelf: 'F-AUS', totalCopies: 2 },
    { title: 'Sapiens', author: 'Yuval Noah Harari', genre: 'HISTORY', publishedYear: 2011, shelf: 'H-HAR', totalCopies: 2 },
    { title: 'The Silk Roads', author: 'Peter Frankopan', genre: 'HISTORY', publishedYear: 2015, shelf: 'H-FRA', totalCopies: 1 },
    { title: 'A Brief History of Time', author: 'Stephen Hawking', genre: 'SCIENCE', publishedYear: 1988, shelf: 'S-HAW', totalCopies: 2 },
    { title: 'Cosmos', author: 'Carl Sagan', genre: 'SCIENCE', publishedYear: 1980, shelf: 'S-SAG', totalCopies: 1 },
    { title: 'Atomic Habits', author: 'James Clear', genre: 'NON_FICTION', publishedYear: 2018, shelf: 'N-CLE', totalCopies: 2 },
    { title: 'The Very Hungry Caterpillar', author: 'Eric Carle', genre: 'CHILDREN', publishedYear: 1969, shelf: 'C-CAR', totalCopies: 4 },
    { title: 'Oxford Dictionary of English', author: 'Oxford University Press', genre: 'REFERENCE', publishedYear: 2010, shelf: 'R-OXF', totalCopies: 1 },
  ] as const;

  const bookId: Record<string, string> = {};
  for (const [i, b] of books.entries()) {
    const created = await prisma.book.create({
      data: { ...b, isbn: `978-1-90000-${String(i + 1).padStart(3, '0')}-0`, availableCopies: b.totalCopies },
    });
    bookId[b.title] = created.id;
  }

  const member = (user: { id: string; email: string; firstName: string; lastName: string }, n: number, joined: number) =>
    prisma.libraryMember.create({
      data: {
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        membershipNumber: `LIB-${String(n).padStart(4, '0')}`,
        joinedOn: day(joined),
        userId: user.id,
      },
    });
  const zara = await member(zaraUser, 1, -400);
  const omar = await member(omarUser, 2, -220);
  const maya = await member(mayaUser, 3, -45);

  type LoanState = 'REQUESTED' | 'ISSUED' | 'OVERDUE' | 'RETURNED';
  const loans: {
    book: string;
    memberId: string;
    state: LoanState;
    issued?: number;
    due?: number;
    returned?: number;
    fineCents?: number;
    notes?: string;
  }[] = [
    { book: 'The Hobbit', memberId: zara.id, state: 'ISSUED', issued: -5, due: 9 },
    { book: 'Cosmos', memberId: zara.id, state: 'REQUESTED', notes: 'For the astronomy club, if it is free this week' },
    { book: 'Sapiens', memberId: omar.id, state: 'OVERDUE', issued: -20, due: -6 },
    { book: 'A Brief History of Time', memberId: omar.id, state: 'ISSUED', issued: -15, due: -1 },
    { book: 'Pride and Prejudice', memberId: omar.id, state: 'RETURNED', issued: -40, due: -26, returned: -23, fineCents: 150 },
    { book: 'Atomic Habits', memberId: maya.id, state: 'ISSUED', issued: -4, due: 3 },
    { book: 'The Very Hungry Caterpillar', memberId: maya.id, state: 'REQUESTED' },
  ];

  for (const l of loans) {
    await prisma.loan.create({
      data: {
        bookId: bookId[l.book],
        memberId: l.memberId,
        state: l.state,
        issuedAt: l.issued === undefined ? null : at(l.issued),
        dueDate: l.due === undefined ? null : day(l.due),
        returnedAt: l.returned === undefined ? null : at(l.returned, 16),
        fineCents: l.fineCents ?? 0,
        notes: l.notes ?? null,
      },
    });
  }

  // Copies out = loans still ISSUED or OVERDUE.
  for (const l of loans) {
    if (l.state === 'ISSUED' || l.state === 'OVERDUE') {
      await prisma.book.update({ where: { id: bookId[l.book] }, data: { availableCopies: { decrement: 1 } } });
    }
  }

  console.log(`Seeded library: ${books.length} books, 3 members (+ librarian login), ${loans.length} loans`);
}
