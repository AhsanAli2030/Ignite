import type { ModuleDef } from '../../../src/gen/def';

/**
 * The smallest useful module — one entity, no workflow, no seed — for timing
 * the everyday change loop (assembly/loop.ts).
 */
export const edgeloop: ModuleDef = {
  name: 'edgeloop',
  entities: [
    {
      model: 'LoopItem',
      expose: 'crud',
      fields: {
        title: 'string',
        qty: 'int=0',
      },
      api: { list: 'ADMIN|USER', detail: 'ADMIN|USER', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['title', 'qty'],
        form: ['title', 'qty'],
      },
    },
  ],
  nav: { section: 'Loop', items: [{ label: 'Items', to: 'loop-item', roles: ['ADMIN', 'USER'] }] },
  seed: false,
};
