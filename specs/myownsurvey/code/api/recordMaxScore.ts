import type { CodeCtx } from '../../platform/code';

function best(form: unknown): number {
  let data: any = form;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch { return 0; }
  }
  const questions: any[] = Array.isArray(data) ? data : Array.isArray(data?.fields) ? data.fields : Array.isArray(data?.questions) ? data.questions : [];
  let total = 0;
  for (const q of questions) {
    const options: any[] = Array.isArray(q?.options) ? q.options : Array.isArray(q?.choices) ? q.choices : [];
    let top = 0;
    for (const o of options) {
      const p = Number(o?.points ?? o?.score ?? 0);
      if (Number.isFinite(p) && p > top) top = p;
    }
    total += top;
  }
  return Math.round(total);
}

export async function run(c: CodeCtx<Record<string, never>>) {
  const row: any = c.row;
  const survey: any = await c.tx.survey.findUnique({ where: { id: row.survey } });
  if (!survey) c.fail(409, 'Survey not found');
  const maxScore = survey.scored ? best(survey.questions) : null;
  await c.write.update('Response', () => c.tx.response.update({ where: { id: row.id }, data: { maxScore } }));
  return { maxScore };
}
