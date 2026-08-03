import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "clinic" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten.
 *
 * Appointment times are relative to seed time, not hardcoded dates. Both
 * appointmentFlow time guards read the wall clock, so a fixed calendar would
 * make check-in permanently allowed and no-show permanently rejected within a
 * day of seeding — the front desk board would be untestable.
 *
 * Data intent (every guard reachable from the seeded board):
 *  - SCHEDULED in 10 min   → checkIn succeeds (inside the 30-min window)
 *  - SCHEDULED in 4 h      → guardCheckIn rejects (too early)
 *  - SCHEDULED 45 min ago  → markNoShow succeeds (past the 15-min grace)
 *  - CHECKED_IN / IN_PROGRESS → the waiting room, begin/complete demoable
 *  - IN_PROGRESS visit has two same-day prescriptions on file, so
 *    effectComplete has a real pointer note to append
 */
export async function seedClinic(prisma: PrismaClient) {
  // Idempotent: rows are linked by generated ids, so these use create()
  // rather than upsert — clear the module's own tables, children first.
  await prisma.appointmentFlowTransition.deleteMany();
  await prisma.appointment.deleteMany();
  await prisma.prescription.deleteMany();
  await prisma.invoice.deleteMany();
  await prisma.doctor.deleteMany();
  await prisma.patient.deleteMany();

  const MINUTE = 60_000;
  const now = Date.now();
  const at = (minutesFromNow: number) => new Date(now + minutesFromNow * MINUTE);
  /** UTC midnight N days from now — for the `@db.Date` columns. */
  const day = (daysFromNow: number) => {
    const d = at(daysFromNow * 24 * 60);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  };

  const [osei, lund, marchetti, menon] = await Promise.all([
    prisma.doctor.create({
      data: {
        firstName: 'Amara',
        lastName: 'Osei',
        email: 'a.osei@clinic.demo',
        phone: '+44 20 7946 0102',
        specialty: 'Cardiology',
        licenseNumber: 'GMC-7741289',
        department: 'Cardiology',
        roomNumber: '204',
        hireDate: day(-2190),
        status: 'ACTIVE',
        consultationFeeCents: 12000,
        bio: 'Interventional cardiologist. Special interest in arrhythmia management.',
      },
    }),
    prisma.doctor.create({
      data: {
        firstName: 'Henrik',
        lastName: 'Lund',
        email: 'h.lund@clinic.demo',
        phone: '+44 20 7946 0118',
        specialty: 'General Medicine',
        licenseNumber: 'GMC-6602431',
        department: 'General Practice',
        roomNumber: '101',
        hireDate: day(-3650),
        status: 'ACTIVE',
        consultationFeeCents: 6500,
      },
    }),
    prisma.doctor.create({
      data: {
        firstName: 'Sofia',
        lastName: 'Marchetti',
        email: 's.marchetti@clinic.demo',
        specialty: 'Dermatology',
        licenseNumber: 'GMC-8813055',
        department: 'Dermatology',
        roomNumber: '310',
        hireDate: day(-1095),
        status: 'ON_LEAVE',
        consultationFeeCents: 9000,
        bio: 'On parental leave until the autumn; clinics covered by Dr Lund.',
      },
    }),
    prisma.doctor.create({
      data: {
        firstName: 'Ravi',
        lastName: 'Menon',
        email: 'r.menon@clinic.demo',
        phone: '+44 20 7946 0155',
        specialty: 'Orthopaedics',
        licenseNumber: 'GMC-7150884',
        department: 'Orthopaedics',
        roomNumber: '215',
        hireDate: day(-1460),
        status: 'ACTIVE',
        consultationFeeCents: 11000,
      },
    }),
  ]);

  const [clara, jonas, mei, oliver, fatima, peter] = await Promise.all([
    prisma.patient.create({
      data: {
        firstName: 'Clara',
        lastName: 'Nwosu',
        email: 'clara.nwosu@patients.demo',
        phone: '+44 7700 900142',
        dateOfBirth: day(-14600),
        gender: 'FEMALE',
        bloodType: 'O_POS',
        allergies: 'Penicillin — rash.',
        insuranceProvider: 'Bupa',
        insuranceNumber: 'BUP-4471902',
        emergencyContact: 'Ada Nwosu (sister)',
        emergencyPhone: '+44 7700 900188',
        registeredOn: day(-820),
        status: 'ACTIVE',
      },
    }),
    prisma.patient.create({
      data: {
        firstName: 'Jonas',
        lastName: 'Weber',
        email: 'jonas.weber@patients.demo',
        phone: '+44 7700 900233',
        dateOfBirth: day(-22800),
        gender: 'MALE',
        bloodType: 'A_NEG',
        insuranceProvider: 'AXA Health',
        insuranceNumber: 'AXA-9930177',
        emergencyContact: 'Lena Weber (wife)',
        emergencyPhone: '+44 7700 900234',
        registeredOn: day(-1510),
        status: 'ACTIVE',
      },
    }),
    prisma.patient.create({
      data: {
        firstName: 'Mei',
        lastName: 'Tanaka',
        email: 'mei.tanaka@patients.demo',
        phone: '+44 7700 900311',
        dateOfBirth: day(-11700),
        gender: 'FEMALE',
        bloodType: 'B_POS',
        allergies: 'Latex.',
        registeredOn: day(-95),
        status: 'ACTIVE',
      },
    }),
    prisma.patient.create({
      data: {
        firstName: 'Oliver',
        lastName: 'Grant',
        email: 'oliver.grant@patients.demo',
        phone: '+44 7700 900407',
        dateOfBirth: day(-27400),
        gender: 'MALE',
        bloodType: 'AB_POS',
        allergies: 'Ibuprofen — gastric bleeding. NSAIDs contraindicated.',
        insuranceProvider: 'Vitality',
        insuranceNumber: 'VIT-2208864',
        emergencyContact: 'Ruth Grant (daughter)',
        emergencyPhone: '+44 7700 900408',
        registeredOn: day(-2400),
        status: 'ACTIVE',
      },
    }),
    prisma.patient.create({
      data: {
        firstName: 'Fatima',
        lastName: 'Zahra',
        email: 'fatima.zahra@patients.demo',
        phone: '+44 7700 900519',
        dateOfBirth: day(-9500),
        gender: 'FEMALE',
        bloodType: 'UNKNOWN',
        registeredOn: day(-12),
        status: 'ACTIVE',
      },
    }),
    prisma.patient.create({
      data: {
        firstName: 'Peter',
        lastName: 'Novak',
        email: 'peter.novak@patients.demo',
        dateOfBirth: day(-19300),
        gender: 'MALE',
        bloodType: 'O_NEG',
        registeredOn: day(-2900),
        status: 'TRANSFERRED',
      },
    }),
  ]);

  const appointments = [
    // ── Today's board ─────────────────────────────────────────────────────
    {
      // checkIn succeeds — inside the 30-minute window.
      scheduledAt: at(10),
      durationMinutes: 20,
      appointmentType: 'FOLLOW_UP' as const,
      reason: 'Blood pressure review, six weeks post-adjustment',
      patientId: clara.id,
      doctorId: osei.id,
      state: 'SCHEDULED' as const,
    },
    {
      // guardCheckIn rejects — too early.
      scheduledAt: at(240),
      durationMinutes: 30,
      appointmentType: 'CONSULTATION' as const,
      reason: 'Persistent cough, four weeks',
      patientId: fatima.id,
      doctorId: lund.id,
      state: 'SCHEDULED' as const,
    },
    {
      // markNoShow succeeds — past the 15-minute grace period.
      scheduledAt: at(-45),
      durationMinutes: 30,
      appointmentType: 'SCREENING' as const,
      reason: 'Annual health screening',
      patientId: jonas.id,
      doctorId: lund.id,
      state: 'SCHEDULED' as const,
    },
    {
      scheduledAt: at(-20),
      durationMinutes: 15,
      appointmentType: 'EMERGENCY' as const,
      reason: 'Chest tightness on exertion — walked in',
      notes: 'Triaged on arrival. ECG requested.',
      patientId: oliver.id,
      doctorId: osei.id,
      state: 'CHECKED_IN' as const,
    },
    {
      // complete → effectComplete finds the two prescriptions issued today.
      scheduledAt: at(-40),
      durationMinutes: 45,
      appointmentType: 'PROCEDURE' as const,
      reason: 'Knee joint injection, right',
      notes: 'Consent taken. Ultrasound guided.',
      patientId: mei.id,
      doctorId: menon.id,
      state: 'IN_PROGRESS' as const,
    },

    // ── History ───────────────────────────────────────────────────────────
    {
      scheduledAt: at(-24 * 60),
      durationMinutes: 30,
      appointmentType: 'CONSULTATION' as const,
      reason: 'Lower back pain, three months',
      notes: 'Referred for MRI. Physio in the interim.',
      patientId: jonas.id,
      doctorId: menon.id,
      state: 'COMPLETED' as const,
    },
    {
      scheduledAt: at(-48 * 60),
      durationMinutes: 20,
      appointmentType: 'FOLLOW_UP' as const,
      reason: 'Eczema review',
      notes: 'Cancelled — Dr Marchetti on leave, rebooking with Dr Lund.',
      patientId: clara.id,
      doctorId: marchetti.id,
      state: 'CANCELLED' as const,
    },
    {
      scheduledAt: at(-72 * 60),
      durationMinutes: 30,
      appointmentType: 'SCREENING' as const,
      reason: 'Diabetic eye screening',
      patientId: peter.id,
      doctorId: lund.id,
      state: 'NO_SHOW' as const,
    },
  ];

  await Promise.all(appointments.map((data) => prisma.appointment.create({ data })));

  await Promise.all([
    // Today, Mei + Dr Menon — the pair effectComplete looks up when the
    // IN_PROGRESS procedure above is completed.
    prisma.prescription.create({
      data: {
        medication: 'Naproxen',
        dosage: '500mg',
        frequency: 'Twice daily with food',
        durationDays: 7,
        instructions: 'Stop if any stomach pain. Take with the PPI below.',
        issuedOn: day(0),
        refillsRemaining: 0,
        status: 'ACTIVE',
        patientId: mei.id,
        doctorId: menon.id,
      },
    }),
    prisma.prescription.create({
      data: {
        medication: 'Omeprazole',
        dosage: '20mg',
        frequency: 'Once daily, mornings',
        durationDays: 7,
        issuedOn: day(0),
        refillsRemaining: 0,
        status: 'ACTIVE',
        patientId: mei.id,
        doctorId: menon.id,
      },
    }),
    prisma.prescription.create({
      data: {
        medication: 'Ramipril',
        dosage: '5mg',
        frequency: 'Once daily',
        durationDays: 84,
        instructions: 'Dose increased from 2.5mg. Review BP in six weeks.',
        issuedOn: day(-42),
        refillsRemaining: 2,
        status: 'ACTIVE',
        patientId: clara.id,
        doctorId: osei.id,
      },
    }),
    prisma.prescription.create({
      data: {
        medication: 'Codeine phosphate',
        dosage: '30mg',
        frequency: 'Up to four times daily as needed',
        durationDays: 5,
        instructions: 'NSAIDs contraindicated — see allergy note.',
        issuedOn: day(-1),
        refillsRemaining: 0,
        status: 'COMPLETED',
        patientId: jonas.id,
        doctorId: menon.id,
      },
    }),
    prisma.prescription.create({
      data: {
        medication: 'Betamethasone cream',
        dosage: '0.1%',
        frequency: 'Thin layer, twice daily',
        durationDays: 14,
        issuedOn: day(-60),
        refillsRemaining: 0,
        status: 'CANCELLED',
        patientId: clara.id,
        doctorId: marchetti.id,
      },
    }),
  ]);

  await Promise.all([
    prisma.invoice.create({
      data: {
        invoiceNumber: 'INV-2026-0418',
        amountCents: 11000,
        issuedOn: day(-1),
        dueOn: day(29),
        status: 'SENT',
        paymentMethod: 'UNPAID',
        patientId: jonas.id,
      },
    }),
    prisma.invoice.create({
      data: {
        invoiceNumber: 'INV-2026-0402',
        amountCents: 12000,
        issuedOn: day(-42),
        dueOn: day(-12),
        status: 'PAID',
        paymentMethod: 'INSURANCE',
        notes: 'Settled by Bupa, claim BUP-4471902.',
        patientId: clara.id,
      },
    }),
    prisma.invoice.create({
      data: {
        invoiceNumber: 'INV-2026-0377',
        amountCents: 9000,
        issuedOn: day(-70),
        dueOn: day(-40),
        status: 'OVERDUE',
        paymentMethod: 'UNPAID',
        notes: 'Second reminder sent. Patient transferred out.',
        patientId: peter.id,
      },
    }),
    prisma.invoice.create({
      data: {
        invoiceNumber: 'INV-2026-0421',
        amountCents: 18500,
        issuedOn: day(0),
        dueOn: day(30),
        status: 'DRAFT',
        paymentMethod: 'UNPAID',
        notes: 'Procedure + consumables. Hold until the injection is signed off.',
        patientId: mei.id,
      },
    }),
    prisma.invoice.create({
      data: {
        invoiceNumber: 'INV-2026-0390',
        amountCents: 6500,
        issuedOn: day(-48),
        dueOn: day(-18),
        status: 'VOID',
        paymentMethod: 'UNPAID',
        notes: 'Raised in error against a cancelled appointment.',
        patientId: oliver.id,
      },
    }),
  ]);

  console.log(
    `Seeded clinic: 6 patients, 4 doctors, ${appointments.length} appointments, 5 prescriptions, 5 invoices`,
  );
}
