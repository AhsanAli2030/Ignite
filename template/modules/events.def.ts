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
        published: 'boolean=true',
      },
      api: { list: 'public', detail: 'public', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['title', 'location', 'startsOn', 'capacity', 'published'],
        form: ['title', 'location', 'startsOn', 'capacity', 'published'],
      },
    },
  ],
  nav: { section: 'Events', items: [{ label: 'Events', to: 'event', roles: ['ADMIN', 'USER'] }] },
  seed: true,
};
