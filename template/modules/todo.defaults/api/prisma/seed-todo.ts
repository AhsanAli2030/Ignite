import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "todo" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten.
 *
 * Due dates are relative to seed time — `dueDateLabel` renders "Overdue by 3d"
 * / "Today" / "in 5d" against the wall clock, so hardcoded dates would drift
 * into an all-overdue board within a fortnight.
 *
 * Two things this seed does deliberately:
 *  - **Rows are owned.** The USER board variant filters `scope:"own"`
 *    (createdById = caller), so tasks seeded with a null owner would leave a
 *    signed-in USER staring at an empty board on a fresh install. Sam's rows
 *    are stamped with Sam's id; the chassis seed runs first and creates them.
 *  - **Every state is populated**, so the stats tiles, the diagram's state
 *    badges and each transition in the row menu all have something to act on.
 */
export async function seedTodo(prisma: PrismaClient) {
  // Idempotent: history rows reference todos, todos reference lists.
  await prisma.todoLifecycleTransition.deleteMany();
  await prisma.todo.deleteMany();
  await prisma.todoList.deleteMany();

  // Seeded by the chassis seed (prisma/seed.ts), which runs before this.
  // Optional-chained rather than asserted: a project may have replaced the
  // demo accounts, and an unowned board is better than a failed seed.
  const [admin, sam] = await Promise.all([
    prisma.user.findUnique({ where: { email: 'admin@codecraft.dev' }, select: { id: true } }),
    prisma.user.findUnique({ where: { email: 'sam@codecraft.dev' }, select: { id: true } }),
  ]);

  const DAY = 24 * 60 * 60_000;
  const at = (daysFromNow: number) => new Date(Date.now() + daysFromNow * DAY);
  /** UTC midnight N days out — `dueDate` is `@db.Date`. */
  const day = (daysFromNow: number) => {
    const d = at(daysFromNow);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  };

  const [platform, launch, personal] = await Promise.all([
    prisma.todoList.create({
      data: {
        name: 'Platform',
        description: 'Chassis, generator and tooling work.',
        colour: 'VIOLET',
        isArchived: false,
        createdById: admin?.id ?? null,
      },
    }),
    prisma.todoList.create({
      data: {
        name: 'Launch',
        description: 'Everything blocking the public launch.',
        colour: 'AMBER',
        isArchived: false,
        createdById: admin?.id ?? null,
      },
    }),
    prisma.todoList.create({
      data: {
        name: 'Sam’s week',
        description: null,
        colour: 'BLUE',
        isArchived: false,
        createdById: sam?.id ?? null,
      },
    }),
  ]);

  const todos = await Promise.all([
    // TODO — start / block / complete / cancel are all legal from here.
    prisma.todo.create({
      data: {
        title: 'Write the migration runbook',
        notes: 'Cover the rollback path as well as the forward one.',
        listId: platform.id,
        priority: 'HIGH',
        dueDate: day(3),
        assigneeName: 'Priya Raman',
        position: 1,
        state: 'TODO' as const,
        createdById: admin?.id ?? null,
      },
    }),
    // Overdue and still open — `dueDateLabel` renders this destructive.
    prisma.todo.create({
      data: {
        title: 'Chase the SSL certificate renewal',
        notes: null,
        listId: launch.id,
        priority: 'URGENT',
        dueDate: day(-4),
        assigneeName: 'Tom Whyte',
        position: 1,
        state: 'TODO' as const,
        createdById: sam?.id ?? null,
      },
    }),
    prisma.todo.create({
      data: {
        title: 'Draft the launch announcement',
        notes: 'Needs a quote from the CEO before it can go out.',
        listId: launch.id,
        priority: 'MEDIUM',
        dueDate: day(6),
        assigneeName: 'Sam Okonjo',
        position: 2,
        state: 'IN_PROGRESS' as const,
        createdById: sam?.id ?? null,
      },
    }),
    prisma.todo.create({
      data: {
        title: 'Swap the staging database to the new instance class',
        notes: null,
        listId: platform.id,
        priority: 'MEDIUM',
        dueDate: day(1),
        assigneeName: 'Priya Raman',
        position: 2,
        state: 'IN_PROGRESS' as const,
        createdById: admin?.id ?? null,
      },
    }),
    // BLOCKED — unblock and cancel are the legal moves; the note explains why.
    prisma.todo.create({
      data: {
        title: 'Enable SSO for the partner tenant',
        notes: null,
        listId: launch.id,
        priority: 'HIGH',
        dueDate: day(9),
        assigneeName: 'Tom Whyte',
        position: 3,
        state: 'BLOCKED' as const,
        createdById: sam?.id ?? null,
      },
    }),
    // DONE — completedAt is stamped, exactly as effectComplete would leave it,
    // so a reopen has something real to clear.
    prisma.todo.create({
      data: {
        title: 'Rotate the deploy keys',
        notes: null,
        listId: platform.id,
        priority: 'LOW',
        dueDate: day(-9),
        completedAt: at(-8),
        assigneeName: 'Priya Raman',
        position: 3,
        state: 'DONE' as const,
        createdById: admin?.id ?? null,
      },
    }),
    prisma.todo.create({
      data: {
        title: 'Book the venue for the launch party',
        notes: null,
        listId: personal.id,
        priority: 'LOW',
        dueDate: day(-2),
        completedAt: at(-2),
        assigneeName: 'Sam Okonjo',
        position: 1,
        state: 'DONE' as const,
        createdById: sam?.id ?? null,
      },
    }),
    prisma.todo.create({
      data: {
        title: 'Evaluate the legacy reporting rewrite',
        notes: null,
        listId: platform.id,
        priority: 'LOW',
        dueDate: null,
        assigneeName: null,
        position: 4,
        state: 'CANCELLED' as const,
        createdById: admin?.id ?? null,
      },
    }),
  ]);

  const [, , announcement, , sso, deployKeys, venue, reporting] = todos;

  // History for the rows that already moved, so the history dialog and the
  // diagram's edge traffic are not empty on a fresh install. `actorId` is a
  // plain string column (no FK), so the seed marker is legitimate.
  await prisma.todoLifecycleTransition.createMany({
    data: [
      { todoId: announcement!.id, from: 'TODO', to: 'IN_PROGRESS', action: 'start', actorId: sam?.id ?? 'seed' },
      {
        todoId: sso!.id,
        from: 'TODO',
        to: 'BLOCKED',
        action: 'block',
        actorId: sam?.id ?? 'seed',
        note: 'Waiting on the partner’s IdP metadata — chased 2 days ago.',
      },
      { todoId: deployKeys!.id, from: 'TODO', to: 'IN_PROGRESS', action: 'start', actorId: admin?.id ?? 'seed' },
      { todoId: deployKeys!.id, from: 'IN_PROGRESS', to: 'DONE', action: 'complete', actorId: admin?.id ?? 'seed' },
      { todoId: venue!.id, from: 'TODO', to: 'DONE', action: 'complete', actorId: sam?.id ?? 'seed' },
      {
        todoId: reporting!.id,
        from: 'TODO',
        to: 'CANCELLED',
        action: 'cancel',
        actorId: admin?.id ?? 'seed',
        note: 'Superseded by the analytics vendor decision.',
      },
    ],
  });

  console.log(`Seeded todo: 3 lists, ${todos.length} tasks, 6 transition history rows`);
}
