import { BadRequestException, ConflictException } from '@nestjs/common';
import type { LoanFlowCtx } from '../workflows/loan-flow.machine';

/**
 * [owned] Guard/effect implementations for the "loanFlow" workflow
 * (module "library"). Scaffolded once by `module:gen` — never regenerated or
 * overwritten, so it's yours to fill in and keep. The generated
 * loan-flow.service.ts dispatches to these by name.
 */

/** Late fine per day past the due date, in cents. */
const FINE_PER_DAY_CENTS = 50;

const DAY = 86_400_000;

/** Midnight UTC of `at` — due dates are calendar days (`@db.Date`). */
function dayStart(at: Date): number {
  return Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate());
}

function ymd(at: Date): string {
  return at.toISOString().slice(0, 10);
}

// Reject when the book has no available copies left.
// @intent: Reject when the book has no available copies left.
export async function guardIssue(ctx: LoanFlowCtx): Promise<void> {
  const book = await ctx.tx.book.findUniqueOrThrow({
    where: { id: ctx.row.bookId },
    select: { title: true, availableCopies: true },
  });
  if (book.availableCopies < 1) {
    throw new BadRequestException(`No copies of "${book.title}" are on the shelf — return one before issuing.`);
  }
}

// Take one copy off the shelf. The conditional decrement (not a plain one)
// closes the race the guard can't: two desks issuing the last copy at once —
// the loser's transaction rolls back here instead of driving the count below 0.
// @intent: Take one copy off the shelf: decrement the book's availableCopies.
export async function effectIssue(ctx: LoanFlowCtx): Promise<void> {
  const { count } = await ctx.tx.book.updateMany({
    where: { id: ctx.row.bookId, availableCopies: { gt: 0 } },
    data: { availableCopies: { decrement: 1 } },
  });
  if (count === 0) {
    throw new ConflictException('The last copy was issued a moment ago — refresh and try again.');
  }
}

// A loan is due through the end of its due date; overdue from the next day.
// @intent: Reject until the due date has passed.
export async function guardMarkOverdue(ctx: LoanFlowCtx): Promise<void> {
  const { dueDate } = ctx.row;
  if (!dueDate) {
    throw new BadRequestException('This loan has no due date, so it cannot be overdue.');
  }
  if (dayStart(new Date()) <= dayStart(dueDate)) {
    throw new BadRequestException(`Not overdue yet — this loan is due on ${ymd(dueDate)}.`);
  }
}

// Back on the shelf (never above totalCopies — the desk may have corrected the
// count by hand while the copy was out), then the late fine: whole calendar
// days between the due date and the day it came back.
// @intent: Put the copy back on the shelf (increment availableCopies) and charge a late fine of 50 cents per day past the due date.
export async function effectReturnBook(ctx: LoanFlowCtx): Promise<void> {
  const { row, tx } = ctx;
  const book = await tx.book.findUniqueOrThrow({
    where: { id: row.bookId },
    select: { availableCopies: true, totalCopies: true },
  });
  await tx.book.update({
    where: { id: row.bookId },
    data: { availableCopies: Math.min(book.availableCopies + 1, book.totalCopies) },
  });

  if (!row.dueDate) return;
  const returnedOn = row.returnedAt ?? new Date();
  const daysLate = Math.max(0, Math.round((dayStart(returnedOn) - dayStart(row.dueDate)) / DAY));
  if (daysLate > 0) {
    await tx.loan.update({ where: { id: row.id }, data: { fineCents: daysLate * FINE_PER_DAY_CENTS } });
  }
}
