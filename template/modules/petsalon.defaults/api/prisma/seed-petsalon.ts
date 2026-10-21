import type { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

/**
 * [owned] A small grooming salon: three groomers, each with their own login,
 * the service menu, four owners with six pets, and appointments in every state.
 *
 * Times are relative to the seed run, because both groomingFlow guards read
 * the wall clock — a fixed calendar would make check-in permanently allowed
 * and no-show permanently rejected a day after seeding. Data intent (every
 * guard reachable from the seeded Salon Board):
 *  - Jess, SCHEDULED in 30 min     → checkIn succeeds (inside the 60-min window)
 *  - Jess, SCHEDULED in 3 h        → guardCheckIn rejects (too early)
 *  - Jess, CHECKED_IN              → complete demoable (sets the pet's lastGroomedOn)
 *  - Tom,  SCHEDULED 40 min ago    → markNoShow succeeds (past the 15-min grace)
 *  - Tom,  SCHEDULED in 90 min     → cancel demoable (asks for a reason)
 *  - Priya, tomorrow               → on Priya's day only; Jess and Tom never see it
 * Live appointments never overlap per groomer or per pet, matching the rule
 * computeGroomingAppointmentEndsAt enforces on every write.
 *
 * Logins (password groomer123 for all three): groomer@codecraft.dev (Jess),
 * tom.groomer@codecraft.dev (Tom), priya.groomer@codecraft.dev (Priya) — each
 * sees only their own appointments.
 *
 * Idempotent: the logins are upserted; everything else is only written into
 * an empty salon.
 */
export async function seedPetsalon(prisma: PrismaClient) {
  const groomerPassword = await bcrypt.hash('groomer123', 10);
  const login = (email: string, firstName: string, lastName: string) =>
    prisma.user.upsert({
      where: { email },
      update: {},
      create: { email, firstName, lastName, role: 'GROOMER', passwordHash: groomerPassword },
    });

  const jessUser = await login('groomer@codecraft.dev', 'Jess', 'Alvarez');
  const tomUser = await login('tom.groomer@codecraft.dev', 'Tom', 'Becker');
  const priyaUser = await login('priya.groomer@codecraft.dev', 'Priya', 'Nair');

  if ((await prisma.groomingService.count()) > 0) {
    console.log('Seeded petsalon (already present)');
    return;
  }

  const MINUTE = 60_000;
  const now = Date.now();
  /** Minute-aligned, so seeded slots line up with what a form can enter. */
  const at = (minutesFromNow: number) => new Date(Math.floor((now + minutesFromNow * MINUTE) / MINUTE) * MINUTE);
  /** UTC midnight N days from now — for the `@db.Date` columns. */
  const day = (daysFromNow: number) => {
    const d = new Date(now + daysFromNow * 24 * 60 * MINUTE);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  };
  /** 10:00 UTC N days from now — for history and tomorrow's book. */
  const morning = (daysFromNow: number, hour = 10) => new Date(day(daysFromNow).getTime() + hour * 60 * MINUTE);

  // ── The menu ────────────────────────────────────────────────────────────
  const menu = [
    { name: 'Bath & Brush', priceCents: 4500, durationMinutes: 60, description: 'Shampoo, conditioner, blow-dry, brush-out, ear clean.' },
    { name: 'Full Groom', priceCents: 7500, durationMinutes: 120, description: 'Bath & Brush plus breed-standard haircut, nails and paw tidy.' },
    { name: 'Puppy Intro Groom', priceCents: 4000, durationMinutes: 45, description: 'A gentle first visit for puppies under six months.' },
    { name: 'Nail Trim', priceCents: 1500, durationMinutes: 15, description: 'Clip and file. Walk-ins welcome.' },
    { name: 'De-shedding Treatment', priceCents: 6500, durationMinutes: 90, description: 'For double coats — undercoat rake, de-shed shampoo, high-velocity dry.' },
    { name: 'Cat Lion Cut', priceCents: 8500, durationMinutes: 90, description: 'Clipper cut leaving mane, boots and tail tip.' },
    { name: 'Holiday Bandana Package', priceCents: 5500, durationMinutes: 75, description: 'Seasonal — returns in December.', isActive: false },
  ];
  const service: Record<string, { id: string; priceCents: number; durationMinutes: number }> = {};
  for (const m of menu) {
    const created = await prisma.groomingService.create({ data: m });
    service[m.name] = { id: created.id, priceCents: created.priceCents, durationMinutes: created.durationMinutes };
  }

  // ── Groomers ────────────────────────────────────────────────────────────
  const jess = await prisma.groomer.create({
    data: {
      firstName: 'Jess',
      lastName: 'Alvarez',
      email: jessUser.email,
      phone: '+1 555 0141',
      specialties: 'Breed cuts, poodles and doodles',
      userId: jessUser.id,
    },
  });
  const tom = await prisma.groomer.create({
    data: {
      firstName: 'Tom',
      lastName: 'Becker',
      email: tomUser.email,
      phone: '+1 555 0172',
      specialties: 'Double coats, nervous dogs',
      userId: tomUser.id,
    },
  });
  const priya = await prisma.groomer.create({
    data: {
      firstName: 'Priya',
      lastName: 'Nair',
      email: priyaUser.email,
      specialties: 'Cats and small animals',
      userId: priyaUser.id,
    },
  });

  // ── Owners and their pets ───────────────────────────────────────────────
  const owner = (firstName: string, lastName: string, phone: string, extra: { address?: string; notes?: string } = {}) =>
    prisma.petOwner.create({
      data: { firstName, lastName, phone, email: `${firstName}.${lastName}@owners.demo`.toLowerCase(), ...extra },
    });
  const rivera = await owner('Elena', 'Rivera', '+1 555 0103', { address: '14 Larch Street' });
  const okafor = await owner('Daniel', 'Okafor', '+1 555 0118', { notes: 'Prefers text messages. Usually collects after 5pm.' });
  const lindqvist = await owner('Ingrid', 'Lindqvist', '+1 555 0127', { address: '3 Harbour View, Apt 9' });
  const chen = await owner('Wei', 'Chen', '+1 555 0156');

  const biscuit = await prisma.pet.create({
    data: {
      name: 'Biscuit', species: 'DOG', breed: 'Cockapoo', size: 'SMALL', coat: 'CURLY', temperament: 'CALM',
      careNotes: 'Teddy-bear face, short all over.', petOwnerId: rivera.id,
    },
  });
  const max = await prisma.pet.create({
    data: {
      name: 'Max', species: 'DOG', breed: 'Golden Retriever', size: 'LARGE', coat: 'DOUBLE', temperament: 'CALM',
      careNotes: 'Hip stiffness — lift into the tub, no long standing.', petOwnerId: okafor.id,
    },
  });
  const luna = await prisma.pet.create({
    data: {
      name: 'Luna', species: 'CAT', breed: 'Maine Coon', size: 'MEDIUM', coat: 'LONG', temperament: 'NERVOUS',
      careNotes: 'Hates the dryer. Towel and low-heat only.', petOwnerId: lindqvist.id,
    },
  });
  const pepper = await prisma.pet.create({
    data: {
      name: 'Pepper', species: 'DOG', breed: 'Miniature Schnauzer', size: 'SMALL', coat: 'WIRE', temperament: 'REACTIVE',
      careNotes: 'Muzzle for nails. Snaps at feet.', petOwnerId: okafor.id,
    },
  });
  const daisy = await prisma.pet.create({
    data: {
      name: 'Daisy', species: 'DOG', breed: 'Bernese Mountain Dog', size: 'GIANT', coat: 'DOUBLE', temperament: 'CALM',
      petOwnerId: chen.id,
    },
  });
  const coco = await prisma.pet.create({
    data: {
      name: 'Coco', species: 'RABBIT', breed: 'Angora', size: 'SMALL', coat: 'LONG', temperament: 'NERVOUS',
      careNotes: 'Brush only — never bathe.', petOwnerId: rivera.id,
    },
  });

  // ── Appointments ────────────────────────────────────────────────────────
  type State = 'SCHEDULED' | 'CHECKED_IN' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED';
  const appointments: {
    pet: { id: string };
    service: string;
    groomer: { id: string };
    scheduledAt: Date;
    state: State;
    notes?: string;
    /** History note for the transition into `state`. */
    why?: string;
  }[] = [
    // Today's board
    { pet: biscuit, service: 'Bath & Brush', groomer: jess, scheduledAt: at(30), state: 'SCHEDULED', notes: 'Owner asks for the bow on the way out.' },
    { pet: luna, service: 'Cat Lion Cut', groomer: jess, scheduledAt: at(180), state: 'SCHEDULED' },
    { pet: max, service: 'Full Groom', groomer: jess, scheduledAt: at(-100), state: 'CHECKED_IN', notes: 'Short summer trim.' },
    { pet: pepper, service: 'Nail Trim', groomer: tom, scheduledAt: at(-40), state: 'SCHEDULED' },
    { pet: daisy, service: 'De-shedding Treatment', groomer: tom, scheduledAt: at(90), state: 'SCHEDULED' },
    { pet: coco, service: 'Bath & Brush', groomer: priya, scheduledAt: morning(1), state: 'SCHEDULED', notes: 'Brush-out only — see care notes.' },
    // History
    { pet: biscuit, service: 'Nail Trim', groomer: jess, scheduledAt: morning(-1, 14), state: 'COMPLETED' },
    { pet: max, service: 'Bath & Brush', groomer: tom, scheduledAt: morning(-12), state: 'COMPLETED' },
    { pet: luna, service: 'Bath & Brush', groomer: priya, scheduledAt: morning(-3, 11), state: 'COMPLETED' },
    { pet: daisy, service: 'Full Groom', groomer: tom, scheduledAt: morning(-2, 9), state: 'CANCELLED', why: 'Owner called — Daisy has a vet visit that morning.' },
    { pet: pepper, service: 'Bath & Brush', groomer: jess, scheduledAt: morning(-6, 15), state: 'NO_SHOW', why: 'No answer on either number.' },
  ];

  // Who "did" the seeded transitions in the history dialog: the groomer's own login.
  const loginOf = new Map<string, string>([
    [jess.id, jessUser.id],
    [tom.id, tomUser.id],
    [priya.id, priyaUser.id],
  ]);
  const actorFor = (groomerId: string) => loginOf.get(groomerId);

  const lastGroomed = new Map<string, Date>();
  for (const a of appointments) {
    const s = service[a.service];
    const endsAt = new Date(a.scheduledAt.getTime() + s.durationMinutes * MINUTE);
    const checkedIn = a.state === 'CHECKED_IN' || a.state === 'COMPLETED';
    const completedAt = a.state === 'COMPLETED' ? endsAt : null;
    const created = await prisma.groomingAppointment.create({
      data: {
        petId: a.pet.id,
        serviceId: s.id,
        groomerId: a.groomer.id,
        scheduledAt: a.scheduledAt,
        endsAt,
        priceCents: s.priceCents,
        state: a.state,
        checkedInAt: checkedIn ? new Date(a.scheduledAt.getTime() - 5 * MINUTE) : null,
        completedAt,
        notes: a.notes ?? null,
      },
    });

    if (completedAt) {
      const d = new Date(Date.UTC(completedAt.getUTCFullYear(), completedAt.getUTCMonth(), completedAt.getUTCDate()));
      const prev = lastGroomed.get(a.pet.id);
      if (!prev || prev < d) lastGroomed.set(a.pet.id, d);
    }

    // The path each seeded row took through groomingFlow, so its history
    // dialog isn't empty. Skipped if no actor can be named.
    const actorId = actorFor(a.groomer.id);
    if (!actorId) continue;
    const steps: { from: State; to: State; action: string; note?: string }[] =
      a.state === 'CHECKED_IN'
        ? [{ from: 'SCHEDULED', to: 'CHECKED_IN', action: 'checkIn' }]
        : a.state === 'COMPLETED'
          ? [
              { from: 'SCHEDULED', to: 'CHECKED_IN', action: 'checkIn' },
              { from: 'CHECKED_IN', to: 'COMPLETED', action: 'complete' },
            ]
          : a.state === 'CANCELLED'
            ? [{ from: 'SCHEDULED', to: 'CANCELLED', action: 'cancel', note: a.why }]
            : a.state === 'NO_SHOW'
              ? [{ from: 'SCHEDULED', to: 'NO_SHOW', action: 'markNoShow', note: a.why }]
              : [];
    for (const step of steps) {
      await prisma.groomingFlowTransition.create({
        data: { groomingAppointmentId: created.id, ...step, note: step.note ?? null, actorId },
      });
    }
  }

  for (const [petId, lastGroomedOn] of lastGroomed) {
    await prisma.pet.update({ where: { id: petId }, data: { lastGroomedOn } });
  }

  console.log(
    `Seeded petsalon: ${menu.length} services, 3 groomers (with logins), 4 owners, 6 pets, ${appointments.length} appointments`,
  );
}
