import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "school" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten.
 *
 * Data intent (every guard reachable from the seeded registry):
 *  - "Further Maths" has capacity 2 and two ENROLLED students, so the APPLIED
 *    row against it makes guardAccept reject — the full-class path
 *  - "Biology" has room, so its APPLIED row accepts cleanly
 *  - one ENROLLED row carries a grade (complete succeeds) and one does not
 *    (guardComplete rejects) — both halves of the grade check
 *  - COMPLETED / DROPPED rows populate the two final states for the tiles
 */
export async function seedSchool(prisma: PrismaClient) {
  // Idempotent: history → grades/enrollments → classes → people.
  await prisma.enrollmentFlowTransition.deleteMany();
  await prisma.grade.deleteMany();
  await prisma.enrollment.deleteMany();
  await prisma.class.deleteMany();
  await prisma.teacher.deleteMany();
  await prisma.student.deleteMany();

  /** UTC midnight N days out — the `date` columns are `@db.Date`. */
  const day = (daysFromNow: number) => {
    const d = new Date(Date.now() + daysFromNow * 24 * 60 * 60_000);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  };

  const [okafor, brandt] = await Promise.all([
    prisma.teacher.create({
      data: {
        firstName: 'Ngozi',
        lastName: 'Okafor',
        email: 'n.okafor@school.demo',
        phone: '+44 161 496 0212',
        subject: 'Mathematics',
        qualification: 'MSc Mathematics, PGCE',
        hireDate: day(-2600),
        status: 'ACTIVE',
        experience: 12,
        office: 'B14',
      },
    }),
    prisma.teacher.create({
      data: {
        firstName: 'Elias',
        lastName: 'Brandt',
        email: 'e.brandt@school.demo',
        phone: null,
        subject: 'Biology',
        qualification: 'BSc Biology, PGCE',
        hireDate: day(-1100),
        status: 'ACTIVE',
        experience: 5,
        office: null,
      },
    }),
  ]);

  const [amelia, kwame, sofia, dara] = await Promise.all([
    prisma.student.create({
      data: {
        firstName: 'Amelia',
        lastName: 'Novak',
        email: 'amelia.novak@school.demo',
        phone: null,
        gradeLevel: 12,
        enrollmentDate: day(-700),
        status: 'ACTIVE',
        gpa: 88,
        parentName: 'Hana Novak',
        parentEmail: 'h.novak@example.com',
        parentPhone: '+44 7700 900201',
      },
    }),
    prisma.student.create({
      data: {
        firstName: 'Kwame',
        lastName: 'Boateng',
        email: 'kwame.boateng@school.demo',
        phone: '+44 7700 900202',
        gradeLevel: 12,
        enrollmentDate: day(-690),
        status: 'ACTIVE',
        gpa: 91,
        parentName: 'Akosua Boateng',
        parentEmail: 'a.boateng@example.com',
        parentPhone: null,
      },
    }),
    prisma.student.create({
      data: {
        firstName: 'Sofia',
        lastName: 'Marchetti',
        email: 'sofia.marchetti@school.demo',
        phone: null,
        gradeLevel: 11,
        enrollmentDate: day(-380),
        status: 'ACTIVE',
        gpa: 76,
        parentName: null,
        parentEmail: null,
        parentPhone: null,
      },
    }),
    prisma.student.create({
      data: {
        firstName: 'Dara',
        lastName: 'Whelan',
        email: 'dara.whelan@school.demo',
        phone: null,
        gradeLevel: 9,
        enrollmentDate: day(-1050),
        status: 'ACTIVE',
        gpa: 69,
        parentName: 'Fiona Whelan',
        parentEmail: 'f.whelan@example.com',
        parentPhone: null,
      },
    }),
  ]);

  // Capacity 2, and two students are already ENROLLED below — this is the
  // class guardAccept must refuse a third place on.
  const furtherMaths = await prisma.class.create({
    data: {
      name: 'Further Mathematics',
      code: 'MATH-FM1',
      subject: 'Mathematics',
      gradeLevel: 12,
      capacity: 2,
      room: 'B12',
      schedule: 'Mon/Wed 09:00',
      status: 'ACTIVE',
      teacherId: okafor.id,
    },
  });
  const biology = await prisma.class.create({
    data: {
      name: 'Biology',
      code: 'BIO-201',
      subject: 'Biology',
      gradeLevel: 11,
      capacity: 24,
      room: 'Lab 3',
      schedule: 'Tue/Thu 11:00',
      status: 'ACTIVE',
      teacherId: brandt.id,
    },
  });
  const foundationMaths = await prisma.class.create({
    data: {
      name: 'Foundation Mathematics',
      code: 'MATH-F9',
      subject: 'Mathematics',
      gradeLevel: 9,
      capacity: 30,
      room: 'B08',
      schedule: 'Daily 13:30',
      status: 'ACTIVE',
      teacherId: okafor.id,
    },
  });

  const enrollments = await Promise.all([
    // Fills Further Maths to capacity. One has a grade (complete succeeds),
    // one does not (guardComplete rejects).
    prisma.enrollment.create({
      data: {
        enrollmentDate: day(-200),
        grade: 'A',
        studentId: amelia.id,
        classId: furtherMaths.id,
        state: 'ENROLLED' as const,
      },
    }),
    prisma.enrollment.create({
      data: {
        enrollmentDate: day(-200),
        grade: null,
        studentId: kwame.id,
        classId: furtherMaths.id,
        state: 'ENROLLED' as const,
      },
    }),
    // APPLIED against the full class → guardAccept rejects.
    prisma.enrollment.create({
      data: {
        enrollmentDate: day(-3),
        grade: null,
        studentId: sofia.id,
        classId: furtherMaths.id,
        state: 'APPLIED' as const,
      },
    }),
    // APPLIED against a class with room → accepts cleanly.
    prisma.enrollment.create({
      data: {
        enrollmentDate: day(-1),
        grade: null,
        studentId: sofia.id,
        classId: biology.id,
        state: 'APPLIED' as const,
      },
    }),
    prisma.enrollment.create({
      data: {
        enrollmentDate: day(-320),
        grade: 'B+',
        studentId: dara.id,
        classId: foundationMaths.id,
        state: 'COMPLETED' as const,
      },
    }),
    prisma.enrollment.create({
      data: {
        enrollmentDate: day(-260),
        grade: null,
        studentId: dara.id,
        classId: biology.id,
        state: 'DROPPED' as const,
      },
    }),
  ]);

  await prisma.grade.createMany({
    data: [
      {
        assessmentName: 'Mock Paper 1',
        score: 82,
        totalScore: 100,
        percentage: 82,
        assessmentDate: day(-40),
        feedback: 'Strong on integration; lost marks on presentation of proofs.',
        studentId: amelia.id,
        classId: furtherMaths.id,
      },
      {
        assessmentName: 'Mock Paper 1',
        score: 91,
        totalScore: 100,
        percentage: 91,
        assessmentDate: day(-40),
        feedback: null,
        studentId: kwame.id,
        classId: furtherMaths.id,
      },
      {
        assessmentName: 'End of Unit 3',
        score: 54,
        totalScore: 80,
        percentage: 68,
        assessmentDate: day(-300),
        feedback: 'Solid progress since the autumn assessment.',
        studentId: dara.id,
        classId: foundationMaths.id,
      },
    ],
  });

  await prisma.enrollmentFlowTransition.createMany({
    data: [
      { enrollmentId: enrollments[0]!.id, from: 'APPLIED', to: 'ENROLLED', action: 'accept', actorId: 'seed' },
      { enrollmentId: enrollments[1]!.id, from: 'APPLIED', to: 'ENROLLED', action: 'accept', actorId: 'seed' },
      { enrollmentId: enrollments[4]!.id, from: 'APPLIED', to: 'ENROLLED', action: 'accept', actorId: 'seed' },
      { enrollmentId: enrollments[4]!.id, from: 'ENROLLED', to: 'COMPLETED', action: 'complete', actorId: 'seed' },
      {
        enrollmentId: enrollments[5]!.id,
        from: 'ENROLLED',
        to: 'DROPPED',
        action: 'drop',
        actorId: 'seed',
        note: 'Timetable clash with Foundation Mathematics.',
      },
    ],
  });

  console.log(
    `Seeded school: 4 students, 2 teachers, 3 classes, ${enrollments.length} enrollments, 3 grades, 5 transition history rows`,
  );
}
