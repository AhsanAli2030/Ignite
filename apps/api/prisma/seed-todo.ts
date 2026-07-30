import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "todo" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten. Fill in real fixture
 * data by hand (model this on this directory's sibling seed-*.ts files) —
 * the generator deliberately invents none.
 */
export async function seedTodo(prisma: PrismaClient) {
  // Idempotent: rows are linked by generated ids, so these use create() rather
  // than upsert — clear the module's own tables first, children before parents.
  await prisma.todo.deleteMany();
  await prisma.todoList.deleteMany();

  const [platform, launch, personal, archived] = await Promise.all([
    prisma.todoList.create({
      data: {
        name: 'Platform Work',
        description: 'Engineering tasks for the current sprint.',
        colour: 'BLUE',
        isArchived: false,
      },
    }),
    prisma.todoList.create({
      data: {
        name: 'Q3 Launch',
        description: 'Everything blocking the September release.',
        colour: 'ROSE',
        isArchived: false,
      },
    }),
    prisma.todoList.create({
      data: {
        name: 'Admin & Ops',
        description: 'Recurring housekeeping that has no other home.',
        colour: 'SLATE',
        isArchived: false,
      },
    }),
    prisma.todoList.create({
      data: {
        name: 'Q1 Retro Actions',
        description: 'Closed out in April. Kept for reference.',
        colour: 'GREEN',
        isArchived: true,
      },
    }),
  ]);

  // Dates are relative to seed time so the dueDateLabel seam shows a live
  // spread of Overdue / Today / Tomorrow / in Nd rather than fossilised dates.
  const day = 86_400_000;
  const at = (offsetDays: number) => new Date(Date.now() + offsetDays * day);

  await Promise.all([
    // Platform Work — a mix that exercises every status and every due band.
    prisma.todo.create({
      data: {
        title: 'Split the Prisma client per app',
        notes: 'Both apps generate into one shared client, so the last generate wins. Needs an output path each.',
        listId: platform.id,
        status: 'IN_PROGRESS',
        priority: 'URGENT',
        dueDate: at(-3),
        assigneeName: 'Alex Morgan',
        position: 10,
      },
    }),
    prisma.todo.create({
      data: {
        title: 'Fix module:remove deleting shared common/ files',
        notes: 'Removing attendance would delete api/src/common/pagination.ts, breaking every generated module.',
        listId: platform.id,
        status: 'TODO',
        priority: 'HIGH',
        dueDate: at(0),
        assigneeName: 'Alex Morgan',
        position: 20,
      },
    }),
    prisma.todo.create({
      data: {
        title: 'Add faceted filters to generated enum columns',
        notes: 'DataTableFacetedFilter exists but the generator never wires it.',
        listId: platform.id,
        status: 'TODO',
        priority: 'MEDIUM',
        dueDate: at(1),
        assigneeName: 'Sam Rivera',
        position: 30,
      },
    }),
    prisma.todo.create({
      data: {
        title: 'Report-output endpoint for work orders',
        notes: 'POST /factory-ops/production-steps/:id/report — maintains WorkOrder.completedQty.',
        listId: platform.id,
        status: 'TODO',
        priority: 'HIGH',
        dueDate: at(4),
        assigneeName: 'Sam Rivera',
        position: 40,
      },
    }),
    prisma.todo.create({
      data: {
        title: 'Await design sign-off on the shift planner',
        notes: 'Blocked pending capacity rules from ops.',
        listId: platform.id,
        status: 'BLOCKED',
        priority: 'MEDIUM',
        dueDate: at(9),
        assigneeName: 'Sam Rivera',
        position: 50,
      },
    }),
    prisma.todo.create({
      data: {
        title: 'Sortable headers on generated tables',
        notes: 'Shipped — every ui.list column now has a sort toggle.',
        listId: platform.id,
        status: 'DONE',
        priority: 'MEDIUM',
        dueDate: at(-8),
        completedAt: at(-6),
        assigneeName: 'Alex Morgan',
        position: 60,
      },
    }),

    // Q3 Launch
    prisma.todo.create({
      data: {
        title: 'Write release notes',
        listId: launch.id,
        status: 'TODO',
        priority: 'HIGH',
        dueDate: at(12),
        assigneeName: 'Alex Morgan',
        position: 10,
      },
    }),
    prisma.todo.create({
      data: {
        title: 'Load-test the factory endpoints',
        notes: '30 routes; check the list queries under 10k work orders.',
        listId: launch.id,
        status: 'TODO',
        priority: 'URGENT',
        dueDate: at(6),
        assigneeName: 'Sam Rivera',
        position: 20,
      },
    }),
    prisma.todo.create({
      data: {
        title: 'Cut the 2.5 release branch',
        listId: launch.id,
        status: 'TODO',
        priority: 'LOW',
        dueDate: at(21),
        position: 30,
      },
    }),
    prisma.todo.create({
      data: {
        title: 'Drop the deprecated aliastore module',
        notes: 'Superseded by amazonstore. Cancelled — kept for a customer on the old shape.',
        listId: launch.id,
        status: 'CANCELLED',
        priority: 'LOW',
        dueDate: at(-14),
        position: 40,
      },
    }),

    // Admin & Ops — no due dates, to show the "—" branch of the seam.
    prisma.todo.create({
      data: {
        title: 'Rotate the staging database credentials',
        listId: personal.id,
        status: 'TODO',
        priority: 'MEDIUM',
        assigneeName: 'Alex Morgan',
        position: 10,
      },
    }),
    prisma.todo.create({
      data: {
        title: 'Tidy orphaned tables left by removed modules',
        notes: 'module:remove leaves tables behind unless the DB push step completes.',
        listId: personal.id,
        status: 'TODO',
        priority: 'LOW',
        position: 20,
      },
    }),
    prisma.todo.create({
      data: {
        title: 'Document the quickstart generator manual',
        listId: personal.id,
        status: 'DONE',
        priority: 'LOW',
        completedAt: at(-2),
        assigneeName: 'Alex Morgan',
        position: 30,
      },
    }),

    // Archived list still holds its items.
    prisma.todo.create({
      data: {
        title: 'Adopt conventional commits',
        listId: archived.id,
        status: 'DONE',
        priority: 'LOW',
        dueDate: at(-96),
        completedAt: at(-90),
        assigneeName: 'Alex Morgan',
        position: 10,
      },
    }),
  ]);

  console.log('Seeded todo: 4 lists, 14 tasks');
}
