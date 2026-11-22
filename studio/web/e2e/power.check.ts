// Self-check for power.ts on fake /sys/class/power_supply trees: `bun power.check.ts` (from studio/web/e2e).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { drawProblem, drawsWithGpu, powerNow } from './power';

const tree = (supplies: Record<string, Record<string, string>>) => {
  const root = mkdtempSync(path.join(tmpdir(), 'power-'));
  for (const [name, files] of Object.entries(supplies)) {
    mkdirSync(path.join(root, name));
    for (const [f, v] of Object.entries(files)) writeFileSync(path.join(root, name, f), `${v}\n`);
  }
  return root;
};
const ac = (supplies: Record<string, Record<string, string>>) => {
  const root = tree(supplies);
  try { return powerNow(root).ac; } finally { rmSync(root, { recursive: true }); }
};

assert.equal(ac({ ACAD: { type: 'Mains', online: '1' }, BAT1: { type: 'Battery', status: 'Charging' } }), true, 'mains online');
assert.equal(ac({ ACAD: { type: 'Mains', online: '0' }, USBC: { type: 'USB', online: '1' }, BAT1: { type: 'Battery', status: 'Charging' } }), true, 'USB-C charging, mains offline');
assert.equal(ac({ ACAD: { type: 'Mains', online: '0' }, USBC: { type: 'USB', online: '0' }, BAT1: { type: 'Battery', status: 'Full' } }), true, 'battery full on a supply that reports nothing');
assert.equal(ac({ ACAD: { type: 'Mains', online: '0' }, USBC: { type: 'USB', online: '0' }, BAT1: { type: 'Battery', status: 'Discharging' } }), false, 'on battery');
assert.equal(ac({ BAT1: { type: 'Battery', status: 'Discharging' } }), false, 'battery only, running down');
assert.equal(ac({}), null, 'no supplies: a desktop or a VM');
const dri = (nodes: string[]) => { const root = mkdtempSync(path.join(tmpdir(), 'dri-')); for (const n of nodes) writeFileSync(path.join(root, n), ''); try { return drawsWithGpu({}, root); } finally { rmSync(root, { recursive: true }); } };
assert.equal(dri(['card1', 'renderD128']), true, 'a render node: the gates draw on the graphics processor');
assert.equal(dri(['card1']), false, 'a card with no render node');
assert.equal(drawsWithGpu({}, '/nonexistent-dri'), false, 'no /dev/dri: a VM, a container');
assert.equal(drawsWithGpu({ MOTION_DRAW: 'software' }, '/dev'), false, 'asked for software');
assert.equal(drawProblem('ANGLE (AMD, AMD Radeon 780M Graphics (radeonsi phoenix ACO), OpenGL ES 3.2 Mesa)'), null, 'a real card');
assert.match(drawProblem('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)') ?? '', /draws in software/, 'SwiftShader is software');
assert.match(drawProblem('') ?? '', /no renderer/, 'no WebGL at all');
console.log('power.check: ok');
