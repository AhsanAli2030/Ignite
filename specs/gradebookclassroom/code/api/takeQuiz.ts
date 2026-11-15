import type { CodeCtx } from '../../platform/code';

export async function run(c: CodeCtx<{ quiz: string; enrolment: string; answers: string }>) {
  const tx: any = c.tx;
  const quiz = await tx.quiz.findUnique({ where: { id: c.input.quiz } });
  if (!quiz) c.fail(404, 'Quiz not found');
  const questions = await tx.quizQuestion.findMany({ where: { quizId: quiz.id } });
  if (questions.length === 0) c.fail(409, 'This quiz has no questions yet');
  let given: Record<string, string> = {};
  try {
    given = JSON.parse(c.input.answers);
  } catch {
    c.fail(400, 'Answers must be a JSON object of question id to option');
  }
  const prior = await tx.quizAttempt.count({
    where: { quizId: quiz.id, enrolmentId: c.input.enrolment, resetAt: null },
  });
  if (prior >= 3) c.fail(409, 'You have used all 3 attempts');
  let right = 0;
  for (const q of questions) if (given[q.id] === q.correctOption) right++;
  const scorePercent = Math.floor((right * 100) / questions.length);
  const passed = scorePercent >= quiz.passMarkPercent;
  const total = await tx.quizAttempt.count({
    where: { quizId: quiz.id, enrolmentId: c.input.enrolment },
  });
  const attempt = await tx.quizAttempt.create({
    data: {
      quizId: quiz.id,
      enrolmentId: c.input.enrolment,
      answers: c.input.answers,
      scorePercent,
      passed,
      takenAt: new Date(),
      attemptNumber: prior + 1,
    },
  });
  void total;
  return { id: attempt.id, scorePercent, passed, message: passed ? 'Passed with ' + scorePercent + '%' : 'Scored ' + scorePercent + '%. Pass mark is ' + quiz.passMarkPercent + '%.' };
}
