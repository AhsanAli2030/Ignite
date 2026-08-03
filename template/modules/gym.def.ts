import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * Gym management — membership plans, members, trainers, scheduled classes and
 * the bookings that link members to classes.
 *
 * Model names are deliberately globally distinct (`GymClass`, not `Class` —
 * the school module already owns that model, and Prisma models share one
 * namespace across the whole schema).
 */
export const gym: ModuleDef = {
  name: 'gym',
  entities: [
    {
      model: 'MembershipPlan',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string!unique',
        description: 'text?',
        priceCents: 'money',
        durationDays: 'int',
        tier: { values: ['BASIC', 'STANDARD', 'PREMIUM', 'ELITE'] },
        classCredits: 'int=0',
        guestPasses: 'int=0',
        ptSessions: 'int=0',
        isActive: 'boolean=true',
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['name', 'tier', 'priceCents', 'durationDays', 'classCredits', 'isActive'],
        form: [
          'name',
          'description',
          'tier',
          'priceCents',
          'durationDays',
          'classCredits',
          'guestPasses',
          'ptSessions',
          'isActive',
        ],
      },
    },
    {
      model: 'Member',
      expose: 'crud',
      audit: true,
      fields: {
        firstName: 'string',
        lastName: 'string',
        email: 'string!unique',
        phone: 'string?',
        joinDate: 'date',
        membershipStart: 'date',
        membershipEnd: 'date',
        status: { values: ['ACTIVE', 'FROZEN', 'EXPIRED', 'CANCELLED'] },
        emergencyContact: 'string?',
        emergencyPhone: 'string?',
        notes: 'text?',
        plan: { relation: 'MembershipPlan', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['firstName', 'lastName', 'email', 'plan', 'status', 'membershipEnd'],
        form: [
          'firstName',
          'lastName',
          'email',
          'phone',
          'joinDate',
          'membershipStart',
          'membershipEnd',
          'status',
          'plan',
          'emergencyContact',
          'emergencyPhone',
          'notes',
        ],
      },
    },
    {
      model: 'Trainer',
      expose: 'crud',
      audit: true,
      fields: {
        firstName: 'string',
        lastName: 'string',
        email: 'string!unique',
        phone: 'string?',
        specialty: 'string',
        certification: 'string?',
        hireDate: 'date',
        status: { values: ['ACTIVE', 'ON_LEAVE', 'INACTIVE'] },
        hourlyRateCents: 'money',
        bio: 'text?',
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['firstName', 'lastName', 'email', 'specialty', 'status', 'hourlyRateCents'],
        form: [
          'firstName',
          'lastName',
          'email',
          'phone',
          'specialty',
          'certification',
          'hireDate',
          'status',
          'hourlyRateCents',
          'bio',
        ],
      },
    },
    {
      model: 'GymClass',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string',
        description: 'text?',
        category: { values: ['YOGA', 'HIIT', 'SPIN', 'STRENGTH', 'PILATES', 'BOXING'] },
        startsAt: 'datetime',
        durationMinutes: 'int',
        capacity: 'int',
        room: 'string?',
        // Class lifecycle is a WORKFLOW (gym.workflow.json's classSchedule) —
        // the generated `state` column replaces the old authored status enum.
        trainer: { relation: 'Trainer', onDelete: 'Restrict' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['name', 'category', 'trainer', 'startsAt', 'durationMinutes', 'capacity'],
        form: [
          'name',
          'description',
          'category',
          'trainer',
          'startsAt',
          'durationMinutes',
          'capacity',
          'room',
        ],
      },
      // Was `spotsRemaining`, which matched no field and so scaffolded a stub
      // with no generated call site — `<field>Label` is the only wired seam
      // shape. Free capacity needs a booking COUNT on the list DTO, which the
      // generator does not emit; the category badge is what can be earned here.
      seams: ['categoryLabel'],
    },
    {
      model: 'Booking',
      expose: 'crud',
      audit: false,
      fields: {
        bookedAt: 'datetime=now',
        // Attendance is a WORKFLOW (gym.workflow.json's bookingFlow) — the
        // generated `state` column replaces the old authored status enum.
        member: { relation: 'Member', onDelete: 'Cascade' },
        gymClass: { relation: 'GymClass', onDelete: 'Cascade' },
      },
      api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui: {
        list: ['member', 'gymClass', 'bookedAt'],
        form: ['member', 'gymClass', 'bookedAt'],
      },
    },
  ],
  nav: {
    section: 'Gym',
    items: [
      { label: 'Members', to: 'member', roles: ['ADMIN'] },
      { label: 'Plans', to: 'membership-plan', roles: ['ADMIN'] },
      { label: 'Trainers', to: 'trainer', roles: ['ADMIN'] },
      { label: 'Classes', to: 'gym-class', roles: ['ADMIN'] },
      { label: 'Bookings', to: 'booking', roles: ['ADMIN'] },
    ],
  },
  seed: true,
};
