import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * Todo — shared task lists.
 *
 * Deliberately two entities. A todo tracker is lists plus items; tags would
 * need many-to-many (which the generator does not emit) and comments would be
 * speculative, so neither is here.
 *
 * `assigneeName` is a plain string rather than a relation to the chassis
 * `User`. That is not a shortcut: `validateDef` rejects a relation whose target
 * is not declared in the same def, so a generated module cannot reference
 * `User` at all. (`manifest.ts`'s `identityPins` handles that case, but
 * validation blocks it first, so the code is unreachable for `.def.ts`
 * modules — only hand-authored `.config.ts` modules like attendance can pin an
 * identity relation.)
 */
export const todo: ModuleDef = {
  name: 'todo',
  entities: [
    {
      model: 'TodoList',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string',
        description: 'text?',
        colour: { values: ['SLATE', 'BLUE', 'GREEN', 'AMBER', 'ROSE', 'VIOLET'] },
        isArchived: 'boolean=false',
      },
      api: {
        list: 'ADMIN|USER',
        detail: 'ADMIN|USER',
        create: 'ADMIN|USER',
        update: 'ADMIN|USER',
        delete: 'ADMIN',
      },
      ui: {
        list: ['name', 'colour', 'description', 'isArchived'],
        form: ['name', 'description', 'colour', 'isArchived'],
      },
    },
    {
      model: 'Todo',
      expose: 'crud',
      audit: true,
      fields: {
        title: 'string',
        notes: 'text?',
        list: { relation: 'TodoList', onDelete: 'Cascade' },
        // Task lifecycle is a WORKFLOW (todo.workflow.json's todoLifecycle) —
        // the generated `state` column replaces the old authored status enum,
        // and with it come the legal-transitions menu, the history dialog and
        // the `completedAt` stamping that a bare enum could never enforce.
        priority: { values: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] },
        dueDate: 'date?',
        completedAt: 'datetime?',
        assigneeName: 'string?',
        // Manual ordering within a list. The generator has no drag-and-drop, so
        // this is an editable number rather than a reorderable UI.
        position: 'int=0',
      },
      api: {
        list: 'ADMIN|USER',
        detail: 'ADMIN|USER',
        create: 'ADMIN|USER',
        update: 'ADMIN|USER',
        delete: 'ADMIN',
      },
      ui: {
        list: ['title', 'list', 'priority', 'dueDate', 'assigneeName'],
        form: [
          'title',
          'notes',
          'list',
          'priority',
          'dueDate',
          'assigneeName',
          'position',
          'completedAt',
        ],
      },
      // `statusLabel` retired with the status enum — the workflow's generated
      // `state` badge column replaces it. `<field>Label` is the only seam name
      // with a generated call site, so `dueDate` is the one left.
      seams: ['dueDateLabel'],
    },
  ],
  nav: {
    section: 'Todos',
    items: [
      { label: 'Tasks', to: 'todo', roles: ['ADMIN', 'USER'] },
      { label: 'Lists', to: 'todo-list', roles: ['ADMIN', 'USER'] },
    ],
  },
  seed: true,
};
