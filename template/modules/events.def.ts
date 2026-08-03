import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * A second, deliberately-different module — no relation to eCommerce, a single
 * entity — authored to prove the generator generalizes. It exercises the `date`
 * field type (Prisma `@db.Date` + zod coerce + a date control + date column),
 * which the eCommerce pilot never used.
 */
export const events: ModuleDef = {
  name: 'events',
  entities: [
    {
      model: 'Event',
      expose: 'crud',
      audit: true,
      fields: {
        title: 'string',
        location: 'string',
        startsOn: 'date', // ← the unexercised type: DateTime @db.Date
        capacity: 'int',
        // Publication is a WORKFLOW (events.workflow.json's eventLifecycle) —
        // the generated `state` column replaces the old authored `published`
        // boolean, which could not express "cancelled" or "already ran".
      },
      api: { list: 'public', detail: 'public', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['title', 'location', 'startsOn', 'capacity'],
        form: ['title', 'location', 'startsOn', 'capacity'],
      },
    },
  ],
  nav: { section: 'Events', items: [{ label: 'Events', to: 'event', roles: ['ADMIN', 'USER'] }] },
  seed: true,
};
