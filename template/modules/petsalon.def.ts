import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * Pet salon — pet owners and their pets, the grooming-service menu (price +
 * duration), the groomers, and the appointments that tie them together.
 *
 * One role beyond ADMIN (declared in petsalon.workflow.json): GROOMER works
 * the floor. A groomer checks their pets in, completes them, marks no-shows
 * and cancels — and sees ONLY their own appointments (per-role row ownership:
 * a signed-in account is linked to its groomer record by `Groomer.user`, an
 * external relation to the chassis `User`). ADMIN is the salon manager / front
 * desk: books appointments and maintains owners, pets, groomers and the menu.
 *
 * Names are prefixed where a bare noun is already taken in the shared Prisma
 * namespace: clinic owns `Appointment`, so ours is `GroomingAppointment`; the
 * owner is `PetOwner` and the menu item `GroomingService` for the same reason
 * (`Owner`/`Service` are too generic to be safe across the catalog).
 *
 * Money and the end time are SERVER-computed on the appointment: the price is
 * read from the menu (a caller-supplied price is a trust boundary with nothing
 * on it) and `endsAt` is `scheduledAt` plus the service's duration — which is
 * also where a groomer's double-booking is rejected (the compute seam is the
 * only server hook that runs inside the create/update transaction). See
 * petsalon.defaults/api/src/petsalon/seams/petsalon.seams.ts.
 *
 * The appointment lifecycle is a WORKFLOW (petsalon.workflow.json's
 * groomingFlow): its `state` column, the `checkedInAt`/`completedAt` stamps and
 * the pet's `lastGroomedOn` all live there, not here.
 */
export const petsalon: ModuleDef = {
  name: 'petsalon',
  entities: [
    {
      model: 'PetOwner',
      expose: 'crud',
      audit: true,
      fields: {
        firstName: 'string',
        lastName: 'string',
        email: 'string!unique',
        phone: 'string',
        address: 'string?',
        notes: 'text?',
      },
      api: {
        list: 'ADMIN|GROOMER',
        detail: 'ADMIN|GROOMER',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['firstName', 'lastName', 'phone', 'email'],
        form: ['firstName', 'lastName', 'email', 'phone', 'address', 'notes'],
      },
    },
    {
      model: 'Pet',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string',
        species: { values: ['DOG', 'CAT', 'RABBIT', 'OTHER'] },
        breed: 'string?',
        size: { values: ['SMALL', 'MEDIUM', 'LARGE', 'GIANT'] },
        coat: { values: ['SHORT', 'MEDIUM', 'LONG', 'DOUBLE', 'CURLY', 'WIRE'] },
        temperament: { values: ['CALM', 'NERVOUS', 'REACTIVE'] },
        // Allergies, sensitive spots, the owner's standing instructions.
        careNotes: 'text?',
        // Machine-written by groomingFlow's `complete` effect — not on the form.
        lastGroomedOn: 'date?',
        // `petOwner`, not `owner`: on an audited entity a relation named
        // `owner` collides with the generated `?own` filter's `ownerId`
        // parameter and the API stops compiling (edge-case report F-16).
        petOwner: { relation: 'PetOwner', onDelete: 'Cascade' },
      },
      api: {
        list: 'ADMIN|GROOMER',
        detail: 'ADMIN|GROOMER',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['name', 'petOwner', 'species', 'breed', 'size', 'temperament', 'lastGroomedOn'],
        // No optional date on this form on purpose: the generated form posts
        // '' for an untouched optional date, which the API turns into
        // `new Date('')` and a 500 (edge-case report F-06).
        form: ['name', 'petOwner', 'species', 'breed', 'size', 'coat', 'temperament', 'careNotes'],
        // The only date worth a range filter on a pet is when it was last in.
        dateField: 'lastGroomedOn',
      },
    },
    {
      model: 'GroomingService',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string!unique',
        description: 'text?',
        priceCents: 'money',
        durationMinutes: 'int=60',
        isActive: 'boolean=true',
      },
      api: {
        list: 'ADMIN|GROOMER',
        detail: 'ADMIN|GROOMER',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['name', 'priceCents', 'durationMinutes', 'isActive'],
        form: ['name', 'description', 'priceCents', 'durationMinutes', 'isActive'],
      },
    },
    {
      model: 'Groomer',
      expose: 'crud',
      audit: true,
      fields: {
        firstName: 'string',
        lastName: 'string',
        email: 'string!unique',
        phone: 'string?',
        specialties: 'string?',
        isActive: 'boolean=true',
        // The identity link: the login this groomer signs in with to see their
        // own day. Required, and Restrict: a login linked to a groomer can't be
        // deleted out from under their appointment history (deactivate it).
        // (Optional + SetNull would model a groomer without a login better, but
        // the generated form posts '' for an untouched optional link -> FK 500,
        // edge-case report F-06; a required picker at least shows the asterisk.)
        user: {
          relation: 'User',
          external: { schema: 'api/prisma/schema/auth.prisma', labelFields: ['email'] },
          onDelete: 'Restrict',
        },
      },
      api: {
        list: 'ADMIN',
        detail: 'ADMIN',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['firstName', 'lastName', 'email', 'phone', 'specialties', 'isActive'],
        form: ['firstName', 'lastName', 'email', 'phone', 'specialties', 'isActive', 'user'],
      },
    },
    {
      model: 'GroomingAppointment',
      expose: 'crud',
      audit: true,
      fields: {
        pet: { relation: 'Pet', onDelete: 'Cascade' },
        service: { relation: 'GroomingService', onDelete: 'Restrict' },
        // Required: it is the GROOMER scope's ownership edge (an ownerless
        // appointment would be invisible to every groomer).
        groomer: { relation: 'Groomer', onDelete: 'Restrict' },
        scheduledAt: 'datetime',
        // Computed — scheduledAt + the service's durationMinutes.
        endsAt: 'datetime',
        // Computed — the service's menu price, frozen once the visit is settled.
        priceCents: 'money',
        // Stamped by groomingFlow (checkIn / complete).
        checkedInAt: 'datetime?',
        completedAt: 'datetime?',
        notes: 'text?',
      },
      api: {
        list: 'ADMIN|GROOMER',
        detail: 'ADMIN|GROOMER',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['scheduledAt', 'endsAt', 'pet', 'service', 'groomer', 'priceCents'],
        form: ['pet', 'service', 'groomer', 'scheduledAt', 'notes'],
        dateField: 'scheduledAt',
      },
      computed: ['endsAt', 'priceCents'],
    },
  ],
  nav: {
    section: 'Pet Salon',
    items: [
      { label: 'Appointments', to: 'grooming-appointment', roles: ['ADMIN', 'GROOMER'] },
      { label: 'Pets', to: 'pet', roles: ['ADMIN', 'GROOMER'] },
      { label: 'Owners', to: 'pet-owner', roles: ['ADMIN', 'GROOMER'] },
      { label: 'Services', to: 'grooming-service', roles: ['ADMIN', 'GROOMER'] },
      { label: 'Groomers', to: 'groomer', roles: ['ADMIN'] },
    ],
  },
  seed: true,
};
