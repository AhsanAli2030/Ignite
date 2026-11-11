// Self-check for power.ts on fake /sys/class/power_supply trees: `bun power.check.ts` (from studio/web/e2e).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { powerNow } from './power';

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
console.log('power.check: ok');
