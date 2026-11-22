import type { CodeCtx } from '../../platform/code';

export async function run(c: CodeCtx<{ description?: string }>) {
  const timer: any = c.row;
  const started = new Date(timer.startedAt).getTime();
  const elapsedMin = Math.max(0, (new Date(c.now).getTime() - started) / 60000);
  const minutes = Math.max(15, Math.round(elapsedMin / 15) * 15);
  const day = new Date(timer.startedAt).toISOString().slice(0, 10);
  const entry = await (c.tx as any).timeEntry.create({
    data: {
      projectId: timer.projectId,
      workDate: new Date(day),
      minutes,
      description: c.input.description ?? timer.description ?? null,
      billable: true,
    },
  });
  await (c.tx as any).activeTimer.delete({ where: { id: timer.id } });
  return { id: entry.id, message: 'Timer stopped: ' + minutes + ' minutes logged.' };
}
