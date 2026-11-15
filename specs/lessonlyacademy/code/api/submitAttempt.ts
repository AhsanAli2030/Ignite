import type { CodeCtx } from '../../platform/code';

type Q = { id?: string; correct?: unknown; answer?: unknown; correctAnswer?: unknown };

export async function run(c: CodeCtx<{ test: string; answers: string }>) {
  const test: any = await c.tx.test.findUnique({ where: { id: c.input.test } });
  if (!test) c.fail(404, 'Test not found');
  let given: Record<string, unknown> = {};
  try {
    given = JSON.parse(c.input.answers);
  } catch {
    c.fail(400, 'Answers must be valid JSON');
  }
  const form: any = test.questions;
  const list: Q[] = Array.isArray(form) ? form : Array.isArray(form?.questions) ? form.questions : [];
  if (list.length === 0) c.fail(409, 'This test has no questions');
  let right = 0;
  list.forEach((q, i) => {
    const key = String(q.id ?? i);
    const want = q.correct ?? q.correctAnswer ?? q.answer;
    if (want !== undefined && JSON.stringify(given[key]) === JSON.stringify(want)) right += 1;
  });
  const score = Math.floor((right * 100) / list.length);
  const passed = score >= test.passMarkPercent;
  const student: any = await c.tx.student.findFirst({ where: { userId: c.actor.id } });
  if (!student) c.fail(403, 'Only students can take tests');
  const attempt: any = await c.write.create('TestAttempt', () =>
    c.tx.testAttempt.create({
      data: { studentId: student.id, testId: test.id, answers: given as any, scorePercent: score, passed },
    }),
  );
  if (passed) {
    const today = new Date();
    await c.write.create('PointEntry', () =>
      c.tx.pointEntry.create({
        data: { studentId: student.id, courseId: test.courseId, reason: 'TEST_PASSED', points: 50, earnedOn: today },
      }),
    );
    const have = await c.tx.certificate.findFirst({ where: { studentId: student.id, courseId: test.courseId } });
    if (!have) {
      await c.write.create('Certificate', () =>
        c.tx.certificate.create({
          data: { studentId: student.id, courseId: test.courseId, issuedOn: today, studentName: student.fullName },
        }),
      );
    }
  }
  return { id: attempt.id, scorePercent: score, passed, message: `Score: ${score}%` };
}
