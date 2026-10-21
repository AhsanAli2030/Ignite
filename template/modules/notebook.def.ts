import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * Starter module: copy this file, rename `notebook` / `Note`, edit the fields.
 * Field shorthands: 'string', 'text?', 'int=0', 'money', 'boolean', 'date', 'datetime',
 * { values: [...] } (enum), { relation: 'Model', onDelete: 'Cascade' }.
 */
export const notebook: ModuleDef = {
  name: 'notebook',
  entities: [
    {
      model: 'Note',
      expose: 'crud',
      audit: true,
      fields: {
        title: 'string',
        body: 'text?',
        pinned: 'boolean',
        priority: { values: ['LOW', 'MEDIUM', 'HIGH'], default: 'MEDIUM' },
        dueOn: 'date?',
      },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN|USER', update: 'ADMIN|USER', delete: 'ADMIN' },
      ui: {
        list: ['title', 'priority', 'pinned', 'dueOn'],
        form: ['title', 'body', 'priority', 'pinned', 'dueOn'],
        search: ['title', 'body'],
      },
    },
  ],
  nav: { section: 'Notebook', items: [{ label: 'Notes', to: 'note', roles: ['ADMIN', 'USER'] }] },
  seed: false,
};
