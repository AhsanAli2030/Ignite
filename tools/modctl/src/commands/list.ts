/** `modctl list` — the catalog: modules (with install state) + shared libraries. */
import { listModuleNames, listSharedNames, resolveManifest, isInstalled } from '../manifests';

export async function runList(): Promise<number> {
  console.log('Modules (template/modules):');
  for (const name of listModuleNames()) {
    if (name === 'chassis') {
      console.log(`  ${'chassis'.padEnd(12)} host frame — always present`);
      continue;
    }
    const m = await resolveManifest(name);
    const state = isInstalled(m) ? 'installed' : 'available';
    console.log(`  ${name.padEnd(12)} [${state.padEnd(9)}] ${m.description}`);
    console.log(`  ${' '.repeat(12)} uses: ${m.uses.join(', ') || '(none)'}`);
  }

  console.log('\nShared libraries (template/shared):');
  for (const name of listSharedNames()) console.log(`  ${name}`);

  return 0;
}
