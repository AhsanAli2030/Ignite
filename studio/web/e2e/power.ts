import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * What decides whether this machine can measure frame times. The `motion` project holds absolute bars (a region holds under 50 ms, a frame of a rise
 * under 20 ms, no long task over 50 ms) that are the product's, and a laptop on battery, or in a power-saving profile, fails them for reasons that are not in the
 * code. So the project starts by asking: on AC power, and in the `performance` platform profile.
 */
export type Power = {
  /** `powerprofilesctl get`, else the CPU's `energy_performance_preference`; null: neither can be read. */
  profile: string | null;
  /** Whether the machine is on outside power (a mains or USB-C supply online, or a battery that is charging or full); null: the machine reports no power supplies at all (a desktop, a VM), which has no battery to run on. */
  ac: boolean | null;
};

const text = (file: string) => { try { return readFileSync(file, 'utf8').trim(); } catch { return null; } };

export function powerNow(supplies = '/sys/class/power_supply', cpu = '/sys/devices/system/cpu/cpu0/cpufreq/energy_performance_preference'): Power {
  let profile: string | null = null;
  try { profile = execFileSync('powerprofilesctl', ['get'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null; } catch { /* not installed, or no daemon */ }
  profile ??= text(cpu);
  const all = existsSync(supplies) ? readdirSync(supplies).map((n) => path.join(supplies, n)) : [];
  const of = (type: string) => all.filter((d) => text(path.join(d, 'type')) === type);
  const outside = [...of('Mains'), ...of('USB')], batteries = of('Battery');
  // a laptop charging over USB-C can show its Mains supply offline while the USB one is online and the battery charges: any of the three is outside power
  const on = outside.some((d) => text(path.join(d, 'online')) === '1') || batteries.some((d) => ['Charging', 'Full'].includes(text(path.join(d, 'status')) ?? ''));
  const ac = on ? true : outside.length || batteries.length ? false : null;
  return { profile, ac };
}

/** Why frame times cannot be trusted here, in a sentence that says what to do; null when they can. */
export function powerProblem({ profile, ac }: Power): string | null {
  if (ac === false) return 'the machine is on battery power: frame times are slower than the product\'s bars allow, so the motion project would fail for reasons that are not in the code. Plug in AC power.';
  if (profile === null) return 'the platform profile cannot be read (neither `powerprofilesctl get` nor the CPU\'s energy_performance_preference answers), so there is no telling whether frame times can be trusted.';
  if (profile !== 'performance') return `the platform profile is "${profile}", not "performance": frame times are slower than the product's bars allow. Run \`powerprofilesctl set performance\`.`;
  return null;
}

/**
 * How the timing gates' browser draws. A person's browser composites the page on the machine's graphics processor. Playwright's default headless browser draws in
 * software, and there every frame of a fade pays for its blur on the processor: 20 to 33 ms a frame for the Build view, read off a trace of the display compositor
 * (2026-11-22), which fails "no frame of the rise over 20 ms" for the measure's own time and not the product's. So where the machine has a graphics processor, the
 * gate that holds the frames of a fade draws with it (motion.spec.ts, 'drawn on the graphics processor'). `MOTION_DRAW=software` is the way it was.
 */
export function drawsWithGpu(env: Record<string, string | undefined> = process.env, dri = '/dev/dri'): boolean {
  if (env.MOTION_DRAW === 'software') return false;
  try { return readdirSync(dri).some((n) => n.startsWith('renderD')); } catch { return false; }   // (a render node: a card the browser can draw with, without a display)
}

/** What a browser is launched with to draw on the graphics processor: the full Chromium in its headless mode (Playwright's headless shell has no such path), through ANGLE on the machine's own GL. */
export const GPU_DRAW = { channel: 'chromium', launchOptions: { args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=gl-egl'] } };

/** Why a browser that was asked to draw on the graphics processor is not doing so, from the renderer it reports (WebGL's unmasked renderer); null when it is. */
export function drawProblem(renderer: string): string | null {
  if (renderer && !/swiftshader|llvmpipe|softpipe|software/i.test(renderer)) return null;
  return `the browser draws in software (${renderer ? `"${renderer}"` : 'it reports no renderer'}) though the machine has a graphics processor: the frames of a fade would be measured at the software renderer's time. Run with MOTION_DRAW=software to measure that way knowingly.`;
}
