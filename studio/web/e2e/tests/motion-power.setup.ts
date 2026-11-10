import { test } from '@playwright/test';
import { powerNow, powerProblem } from '../power';

// The `motion` project depends on this one: when the machine cannot measure frame times, the motion project does not run, and this says why.
test('the machine can measure frame times: AC power, and the performance platform profile', () => {
  const why = powerProblem(powerNow());
  if (why) throw new Error(`The motion project did not run: ${why}`);
});
