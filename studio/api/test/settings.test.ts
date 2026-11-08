import { expect, test } from 'bun:test';
import { SettingsService } from '../src/studio/settings.service';

/** The limits the API keeps: a number outside what Settings asks for is saved as the nearest one inside (studio-shared LIMIT_RANGES). */
function service() {
  const saved: Record<string, unknown>[] = [];
  const row = { id: 1, turns: 120, costUsd: 12, minutes: 45, gateRounds: 3, concurrency: 1, review: false };
  const prisma = {
    studioSetting: {
      upsert: async () => row,
      update: async ({ data }: { data: Record<string, unknown> }) => { saved.push(data); Object.assign(row, data); return row; },
    },
  };
  return { svc: new SettingsService(prisma as never), saved, row };
}

test('gate rounds never save as 0: the screen asks for at least 1, so the server keeps at least 1', async () => {
  const { svc, saved } = service();
  expect((await svc.update({ limits: { gateRounds: 0 } })).limits.gateRounds).toBe(1);
  expect(saved.at(-1)).toEqual({ gateRounds: 1 });
});

test('every limit is cut to its range, and one that is not a number is left as it was', async () => {
  const { svc, saved } = service();
  await svc.update({ limits: { turns: 5, minutes: 9999, gateRounds: 99, costUsd: 9999 }, concurrency: 0 });
  expect(saved.at(-1)).toEqual({ turns: 10, minutes: 600, gateRounds: 10, concurrency: 1, costUsd: 500 });
  await svc.update({ limits: { turns: 'lots' as never, costUsd: -3 } });
  expect(saved.at(-1)).toEqual({});
});

test('a gate-rounds 0 stored before the least was 1 is read as 1, by the screen and by the worker', async () => {
  const { svc, row } = service();
  Object.assign(row, { gateRounds: 0 });
  expect((await svc.limits()).gateRounds).toBe(1);
  expect((await svc.view()).limits.gateRounds).toBe(1);
  Object.assign(row, { gateRounds: 4 });
  expect((await svc.limits()).gateRounds).toBe(4);
});
