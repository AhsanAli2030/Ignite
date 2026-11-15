export function maxScore(form: unknown): number {
  let data: any = form;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch { return 0; }
  }
  const questions: any[] = Array.isArray(data) ? data : Array.isArray(data?.fields) ? data.fields : Array.isArray(data?.questions) ? data.questions : [];
  let total = 0;
  for (const q of questions) {
    const options: any[] = Array.isArray(q?.options) ? q.options : Array.isArray(q?.choices) ? q.choices : [];
    let best = 0;
    for (const o of options) {
      const p = Number(o?.points ?? o?.score ?? 0);
      if (Number.isFinite(p) && p > best) best = p;
    }
    total += best;
  }
  return Math.round(total);
}
