import { afterEach, beforeAll, beforeEach, expect, test } from 'bun:test';
import { claudeChildEnv } from '../src/studio/paths';
import { childEnv } from '../src/studio/proc';
import { SettingsService } from '../src/studio/settings.service';
import { emptyBrief, emptySiteBrief } from '../src/studio/shared';
import { asked, events, install, reset, run, world } from './interview-harness';

/**
 * The interview's model and effort chosen in Settings (StudioSetting, one row): they reach the interviewer's environment, the app's and the
 * website's, as STUDIO_MODEL_INTERVIEW and STUDIO_EFFORT_INTERVIEW, and no other child's; Settings reports them and refuses what Studio can't price.
 */
beforeAll(install);
beforeEach(reset);
const saved = { ...process.env };
afterEach(() => { for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved); });

function settings(row: Record<string, unknown> = {}) {
  const base = { id: 1, turns: 120, costUsd: 12, minutes: 45, gateRounds: 3, concurrency: 1, review: false, interviewModel: null as string | null, interviewEffort: null as string | null, ...row };
  const prisma = {
    studioSetting: {
      upsert: async () => base,
      update: async ({ data }: { data: Record<string, unknown> }) => { Object.assign(base, data); return base; },
    },
  };
  return { svc: new SettingsService(prisma as never), row: base };
}

/**
 * The environment an interviewer is really started with: an app's read of its description (plan mode: whatever effort Settings or the
 * environment chose, never one of the read's own), a website's turn, or an edit of an app's brief.
 */
async function interviewerEnv(chosen: NodeJS.ProcessEnv, what: 'APP' | 'SITE' | 'edit') {
  reset();
  run.chosen = chosen;
  const w = world(what === 'SITE' ? 'SITE' : 'APP', what === 'edit' ? [...asked] : what === 'APP' ? asked.slice(0, 1) : asked.slice(0, 3), what === 'SITE' ? emptySiteBrief() : emptyBrief());
  if (what === 'APP') {
    run.lines = [{ type: 'finish', summary: 'Bookings for six clinics.', decided: [], ready: true }];
    await w.app().read(w.project, events().emit);
  } else {
    run.lines = [{ type: 'ask', question: 'What must never happen?', dimension: 'purpose', suggestions: ['a', 'b'] }];
    if (what === 'edit') await w.svc().edit(w.project, 'Take out: who pays', events().emit);
    else await (w.svc() as { turn: (p: unknown, emit: unknown) => Promise<unknown> }).turn(w.project, events().emit);
  }
  return childEnv(run.started[0].env);
}

test('what Settings chose reaches the interviewer of an app, of a website and of a brief edit, on the key', async () => {
  Object.assign(process.env, { STUDIO_MODEL_INTERVIEW: 'env-model', STUDIO_EFFORT_INTERVIEW: 'medium', STUDIO_CLAUDE_AUTH: 'interview-key', ANTHROPIC_API_KEY: 'sk-test' });
  const { svc } = settings({ interviewModel: 'claude-haiku-5-5', interviewEffort: 'high' });
  const chosen = await svc.interviewEnv();
  for (const what of ['APP', 'SITE', 'edit'] as const) {
    expect(await interviewerEnv(chosen, what)).toMatchObject({ STUDIO_MODEL_INTERVIEW: 'claude-haiku-5-5', STUDIO_EFFORT_INTERVIEW: 'high', STUDIO_CLAUDE_AUTH: 'api-key', ANTHROPIC_API_KEY: 'sk-test' });
  }
});

test('what Settings did not choose is the environment’s own, one at a time', async () => {
  Object.assign(process.env, { STUDIO_MODEL_INTERVIEW: 'env-model', STUDIO_EFFORT_INTERVIEW: 'medium' });
  expect(await interviewerEnv(await settings().svc.interviewEnv(), 'APP')).toMatchObject({ STUDIO_MODEL_INTERVIEW: 'env-model', STUDIO_EFFORT_INTERVIEW: 'medium' });
  expect(await interviewerEnv(await settings({ interviewEffort: 'max' }).svc.interviewEnv(), 'APP')).toMatchObject({ STUDIO_MODEL_INTERVIEW: 'env-model', STUDIO_EFFORT_INTERVIEW: 'max' });
});

test('a build child keeps the environment’s model and effort whatever Settings chose for the interview', async () => {
  Object.assign(process.env, { STUDIO_MODEL_INTERVIEW: 'env-model', STUDIO_EFFORT_INTERVIEW: 'medium' });
  const { svc } = settings({ interviewModel: 'claude-haiku-5-5', interviewEffort: 'max' });
  expect(await svc.interviewEnv()).toEqual({ STUDIO_MODEL_INTERVIEW: 'claude-haiku-5-5', STUDIO_EFFORT_INTERVIEW: 'max' });
  const build = childEnv(claudeChildEnv());   // how every build, plan, change and namer child is made: no interview setting is added
  expect(build).toMatchObject({ STUDIO_MODEL_INTERVIEW: 'env-model', STUDIO_EFFORT_INTERVIEW: 'medium' });
});

test('GET reports what the interview will use, which of the two Settings set, and the models that can be priced', async () => {
  Object.assign(process.env, { STUDIO_MODEL_INTERVIEW: 'env-model', STUDIO_EFFORT_INTERVIEW: 'medium' });
  const { svc } = settings();
  let v = (await svc.view()).interview;
  expect(v).toMatchObject({ model: 'env-model', effort: 'medium', env: { model: 'env-model', effort: 'medium' }, set: { model: false, effort: false } });
  expect(v.models).toEqual(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']);
  await svc.update({ interview: { model: 'claude-haiku-5-5' } });
  v = (await svc.view()).interview;
  expect(v).toMatchObject({ model: 'claude-haiku-5-5', effort: 'medium', env: { model: 'env-model', effort: 'medium' }, set: { model: true, effort: false } });   // the server's own stays what it is
  await svc.update({ interview: { effort: 'xhigh' } });
  expect((await svc.view()).interview).toMatchObject({ model: 'claude-haiku-5-5', effort: 'xhigh', set: { model: true, effort: true } });
});

test('PATCH refuses a model that cannot be priced and an effort that is not one of the five, saving nothing, and null clears', async () => {
  Object.assign(process.env, { STUDIO_MODEL_INTERVIEW: 'env-model', STUDIO_EFFORT_INTERVIEW: 'medium' });
  const { svc, row } = settings({ interviewModel: 'claude-haiku-5-5', interviewEffort: 'low' });
  const refused = async (interview: unknown) => {
    const e = await svc.update({ limits: { turns: 500 }, interview } as never).catch((x) => x);
    expect(e.getStatus?.()).toBe(400);
    expect(row).toMatchObject({ turns: 120, interviewModel: 'claude-haiku-5-5', interviewEffort: 'low' });   // the limits sent with it were not saved either
    return e.message as string;
  };
  expect(await refused({ model: 'gpt-4' })).toBe('Studio can’t price that model, so the interview can’t use it. Choose one from the list.');
  expect(await refused({ model: 7 })).toContain('can’t price');
  expect(await refused({ model: 'constructor' })).toContain('can’t price');
  expect(await refused({ effort: 'fast' })).toBe('The interview’s effort is one of Low, Medium, High, Extra high or Max.');
  expect(await refused({ effort: 'Medium' })).toContain('effort is one of');
  expect(await refused('claude-haiku-5-5')).toBe('Send the interview’s model and effort as text.');
  expect(await refused([])).toBe('Send the interview’s model and effort as text.');
  await svc.update({ interview: { model: null, effort: null } });
  expect(row).toMatchObject({ interviewModel: null, interviewEffort: null });
  expect((await svc.view()).interview).toMatchObject({ model: 'env-model', effort: 'medium', set: { model: false, effort: false } });
});

test('a change to something else leaves the interview’s choice as it was', async () => {
  const { svc, row } = settings({ interviewModel: 'claude-sonnet-5-5', interviewEffort: 'high' });
  await svc.update({ concurrency: 3, interview: {} });
  expect(row).toMatchObject({ concurrency: 3, interviewModel: 'claude-sonnet-5-5', interviewEffort: 'high' });
});
